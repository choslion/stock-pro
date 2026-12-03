import unittest
from unittest.mock import patch
from xml.etree import ElementTree as ET

import httpx

from backend import main


def rss_response(request, titles):
    root = ET.Element("rss")
    channel = ET.SubElement(root, "channel")
    for index, title in enumerate(titles):
        item = ET.SubElement(channel, "item")
        ET.SubElement(item, "title").text = title
        ET.SubElement(item, "link").text = f"https://{request.url.host}/article/{index}"
        ET.SubElement(item, "pubDate").text = "Thu, 03 Dec 2026 08:00:00 GMT"
    return httpx.Response(200, content=ET.tostring(root), request=request)


class NewsTests(unittest.TestCase):
    def test_news_and_official_feeds_remain_separate_when_a_source_fails(self):
        def respond(url, **_):
            request = httpx.Request("GET", url)
            titles = {
                "www.yna.co.kr": ["코스피 마감", "내일 전국 날씨"],
                "www.hankyung.com": ["기업 공급 계약 체결"],
                "feeds.finance.yahoo.com": ["US stocks open higher"],
                "www.bok.or.kr": ["통화정책방향"],
                "www.federalreserve.gov": ["FOMC statement"],
            }.get(request.url.host)
            if titles is None:
                return httpx.Response(503, request=request)
            return rss_response(request, titles)

        with patch.object(main.httpx, "get", side_effect=respond), patch.object(main, "_cache", {}):
            result = main._fetch_news()

        self.assertEqual({item["source"] for item in result["items"]}, {"연합뉴스", "한국경제", "Yahoo Finance"})
        self.assertNotIn("내일 전국 날씨", [item["title"] for item in result["items"]])
        self.assertEqual({item["source"] for item in result["official_items"]}, {"한국은행", "미 연준"})
        self.assertTrue(all(item["published"] == "2026-12-03T08:00:00Z" for item in result["official_items"]))

    def test_recent_coverage_survives_a_temporary_feed_failure(self):
        yahoo_failed = False

        def respond(url, **_):
            request = httpx.Request("GET", url)
            if yahoo_failed and request.url.host == "feeds.finance.yahoo.com":
                return httpx.Response(503, request=request)
            return rss_response(request, ["코스피 마감"])

        with patch.object(main.httpx, "get", side_effect=respond), patch.object(main, "_cache", {}):
            main._fetch_news()
            yahoo_failed = True
            fallback = main._fetch_news()
            main._cache["news-feed:Yahoo Finance"]["ts"] -= main._CACHE_HARD_TTL
            expired = main._fetch_news()

        self.assertIn("Yahoo Finance", [item["source"] for item in fallback["items"]])
        self.assertNotIn("Yahoo Finance", [item["source"] for item in expired["items"]])
