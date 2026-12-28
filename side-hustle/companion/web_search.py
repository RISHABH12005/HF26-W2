"""Explicit query only. Never fetch URLs returned by a search provider."""
from urllib.parse import urlsplit


def search_web(query, lookup=None):
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 300:
        raise ValueError("Enter a search query of 1–300 characters.")
    query = " ".join(query.split())
    if lookup is None:
        try:
            from ddgs import DDGS
        except ImportError as exc:
            raise ValueError("Update companion requirements and restart to enable search.") from exc
        lookup = DDGS(timeout=10).text
    try:
        rows = list(lookup(query, backend="duckduckgo", max_results=5))
    except Exception as exc:
        raise ValueError("Search provider unavailable. Retry or attach a public URL.") from exc
    results = []
    seen = set()
    for row in rows:
        url = str(row.get("href", "")).strip()
        try:
            parts = urlsplit(url)
            if parts.scheme not in ("https", "http") or not parts.hostname or parts.username is not None:
                continue
        except ValueError:
            continue
        if url in seen or len(url) > 700 or any(c.isspace() for c in url):
            continue
        seen.add(url)
        title = " ".join(str(row.get("title", "")).split())[:160]
        body = " ".join(str(row.get("body", "")).split())[:500]
        results.append(f"{title}\n{url}\n{body}")
        if len(results) == 5:
            break
    if not results:
        raise ValueError("No usable results. Try a different query.")
    return {"kind": "website", "label": "Search: " + query[:90],
            "text": "\n\n".join(results), "truncated": False}
