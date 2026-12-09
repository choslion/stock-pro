import json
import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request

from backend import main


def make_request(forwarded=None, client=("10.0.0.1", 5000)):
    headers = [(b"x-forwarded-for", forwarded.encode())] if forwarded else []
    return Request({"type": "http", "headers": headers, "client": client})


class ChatQuotaTests(unittest.TestCase):
    def test_rejected_chat_message_does_not_use_quota(self):
        with patch.object(main, "_cache", {}):
            with self.assertRaises(HTTPException) as ctx:
                main.post_chat(main.ChatRequest(message="가" * 51), make_request())

            self.assertEqual(ctx.exception.status_code, 400)
            self.assertFalse([key for key in main._cache if key.startswith("rl_")])

    def test_client_ip_ignores_values_the_client_can_forge(self):
        self.assertEqual(main._get_client_ip(make_request("6.6.6.6, 1.2.3.4")), "1.2.3.4")
        self.assertEqual(main._get_client_ip(make_request()), "10.0.0.1")
        self.assertEqual(main._get_client_ip(make_request(client=None)), "unknown")

    def test_one_ip_cannot_use_the_whole_daily_quota(self):
        clock = iter(range(0, 10_000, 100))   # 분당 제한에 걸리지 않게 호출 간격을 벌린다
        with patch.object(main, "_cache", {}), patch.object(main.time, "time", lambda: next(clock)):
            for _ in range(main._AI_IP_DAILY_LIMIT):
                main._check_rate_limits("1.1.1.1")
            with self.assertRaises(HTTPException) as ctx:
                main._check_rate_limits("1.1.1.1")
            main._check_rate_limits("2.2.2.2")

        self.assertEqual(ctx.exception.status_code, 429)

    def test_limit_rejection_does_not_count_toward_other_limits(self):
        with patch.object(main, "_cache", {}):
            for _ in range(main._AI_IP_PER_MINUTE):
                main._check_rate_limits("1.1.1.1")
            with self.assertRaises(HTTPException):
                main._check_rate_limits("1.1.1.1")
            daily = next(v for k, v in main._cache.items() if k.startswith("rl_daily_"))

        self.assertEqual(daily["count"], main._AI_IP_PER_MINUTE)


class CachePruneTests(unittest.TestCase):
    def test_prune_drops_stale_entries_but_keeps_briefing(self):
        now = 1_000_000.0
        cache = {
            "search_old": {"data": [], "ts": now - main._CACHE_MAX_AGE - 1},
            "ai_briefing": {"data": {}, "ts": now - main._CACHE_MAX_AGE - 1},
            "kospi": {"data": {}, "ts": now},
        }
        with patch.object(main, "_cache", cache):
            main._prune_cache(now)

        self.assertEqual(set(cache), {"ai_briefing", "kospi"})

    def test_overflow_evicts_oldest_but_never_rate_limit_counters(self):
        now = 1_000_000.0
        cache = {"rl_daily_2026-12-09": {"count": 15, "ts": now - 999}}
        cache.update({f"search_{i}": {"data": [], "ts": now - 500 + i} for i in range(5)})
        with patch.object(main, "_cache", cache), patch.object(main, "_CACHE_MAX_ENTRIES", 3):
            main._prune_cache(now)

        self.assertEqual(set(cache), {"rl_daily_2026-12-09", "search_3", "search_4"})


class ChatStreamTests(unittest.TestCase):
    def test_stream_sends_notice_and_done_when_api_fails(self):
        with (
            patch.dict(os.environ, {"ANTHROPIC_API_KEY": "test"}),
            patch("anthropic.Anthropic", side_effect=RuntimeError("overloaded")),
            patch("traceback.print_exc"),
        ):
            events = list(main._stream_chat("안녕", [], ""))

        self.assertEqual(events[-1], "data: [DONE]\n\n")
        notice = json.loads(events[0].removeprefix("data: "))["text"]
        self.assertIn("답변을 가져오지 못했습니다", notice)
        self.assertNotIn("overloaded", notice)


if __name__ == "__main__":
    unittest.main()
