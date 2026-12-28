import unittest
from web_search import search_web


class SearchTests(unittest.TestCase):
    def test_invalid(self):
        for query in [None, "", " ", "x" * 301]:
            with self.assertRaises(ValueError):
                search_web(query, self.fail)

    def test_bounded_public_results(self):
        def mock(query, **kwargs):
            self.assertEqual(query, "नया सवाल")
            self.assertEqual(kwargs, {"backend": "duckduckgo", "max_results": 5})
            return [{"href": "javascript:alert(1)"}, {"href": "https://example.org/0"}] + [
                {"href": f"https://example.org/{i}", "title": "Result", "body": "a"*900}
                for i in range(8)]
        result = search_web(" नया  सवाल ", mock)
        self.assertEqual(result["text"].count("https://"), 5)
        self.assertNotIn("javascript:", result["text"])
        self.assertNotIn("a"*501, result["text"])

    def test_empty(self):
        with self.assertRaisesRegex(ValueError, "No usable"):
            search_web("query", lambda *a, **k: [])


if __name__ == "__main__":
    unittest.main()
