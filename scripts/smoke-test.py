#!/usr/bin/env python3
"""Exercise the CMS and public API from a running development instance."""

import argparse
import getpass
import http.cookiejar
import json
import os
import struct
import sys
import uuid
import zlib
from datetime import datetime
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import HTTPCookieProcessor, HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")
        self.opener = build_opener(NoRedirect(), HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.csrf = None
        self.cleanup = []

    def request(self, method, path, *, expected=200, data=None, multipart=None, csrf=True):
        parsed = urlsplit(path)
        if parsed.scheme or parsed.netloc or not path.startswith("/") or path.startswith("//"):
            raise AssertionError(f"Invalid request path: {path}")
        headers = {"Accept": "application/json" if path.startswith("/api/") else "*/*"}
        if csrf and self.csrf and method in {"POST", "PUT", "DELETE"}:
            headers["X-CSRF-Token"] = self.csrf
        body = None
        if multipart:
            filename, mime, contents = multipart
            boundary = "mingtian-" + uuid.uuid4().hex
            headers["Content-Type"] = "multipart/form-data; boundary=" + boundary
            body = (
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
                f"Content-Type: {mime}\r\n\r\n"
            ).encode("ascii") + contents + f"\r\n--{boundary}--\r\n".encode("ascii")
        elif data is not None:
            headers["Content-Type"] = "application/json; charset=utf-8"
            body = json.dumps(data, ensure_ascii=False).encode()

        request = Request(
            self.base + path,
            headers=headers,
            method=method,
            data=body,
        )
        try:
            response = self.opener.open(request, timeout=10)
        except HTTPError as error:
            response = error

        with response:
            content = response.read()
            result = json.loads(content) if content and response.headers.get_content_type() == "application/json" else content
            statuses = expected if isinstance(expected, tuple) else (expected,)
            if response.status not in statuses:
                error_code = result.get("code") if isinstance(result, dict) else None
                raise AssertionError(
                    f"{method} {path}: HTTP {response.status}, expected {statuses}"
                    + (f" ({error_code})" if error_code else "")
                )
            if response.status >= 400:
                check(isinstance(result, dict) and result.get("code") and result.get("message"),
                      f"{method} {path}: missing structured error")
            return response.status, result

    def create(self, resource, *, data=None, multipart=None):
        _, result = self.request(
            "POST", "/api/admin/" + resource, data=data, multipart=multipart, expected=201,
        )
        self.cleanup.append(resource_path(resource, result["id"]))
        return result

    def rejects_create(self, admin_resource, expected, *, data=None, multipart=None, csrf=True):
        status, result = self.request(
            "POST", "/api/admin/" + admin_resource, expected=(expected, 201), data=data,
            multipart=multipart, csrf=csrf,
        )
        if status == 201:
            self.cleanup.append(resource_path(admin_resource, result["id"]))
            raise AssertionError(f"Expected HTTP {expected} when creating {admin_resource}, got {status}")

    def clear_fixtures(self):
        problems = []
        for path in reversed(self.cleanup):
            try:
                self.request("DELETE", path, expected=(200, 204, 404))
            except (AssertionError, OSError, ValueError) as error:
                problems.append(str(error))
        return problems


def resource_path(resource, resource_id):
    return f"/api/admin/{resource}/{quote(str(resource_id), safe='')}"


def check(condition, description):
    if not condition:
        raise AssertionError(description)


def png_pixel(rgb):
    """Return a valid 1×1 PNG from standard-library code."""
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    header = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(b"\0" + bytes(rgb)))
        + chunk(b"IEND", b"")
    )


def run(api, username, password):
    token = uuid.uuid4().hex[:12]
    sample = "cms-smoke-" + token
    today = datetime.now(ZoneInfo("Asia/Shanghai")).date().isoformat()
    for path, marker in (
        ("/", "智养好蛋"),
        ("/news.html", "最新动态"),
        ("/join.html", "寻找与我们同行的你"),
        ("/contact.html", "合作意向"),
        ("/admin/", "工作台"),
    ):
        _, html = api.request("GET", path)
        check(marker.encode() in html, f"{path} did not serve the expected template")
    print("PASS portal and admin templates")

    api.request("GET", "/api/admin/session", expected=401)
    api.request("GET", "/api/admin/articles", expected=401)
    api.request("POST", "/api/admin/login", data={"username": sample, "password": sample}, expected=401)
    _, session = api.request("POST", "/api/admin/login", data={"username": username, "password": password})
    api.csrf = session["csrfToken"]
    check(session["username"] == username and session["role"] == "admin", "Unexpected login session")
    _, restored_session = api.request("GET", "/api/admin/session")
    check(restored_session["username"] == username, "Cookie session was not retained")
    api.rejects_create("categories", 403, data={"id": sample, "name": sample}, csrf=False)
    print("PASS authentication, session and CSRF protection")

    original_png = png_pixel((31, 111, 211))
    replacement_png = png_pixel((211, 111, 31))
    invalid_uploads = [
        (sample + "-wrong.svg", "image/svg+xml", original_png),
        (sample + "-wrong.png", "text/html", original_png),
        (sample + "-fake.png", "image/png", b"<script>alert(1)</script>"),
    ]
    for upload in invalid_uploads:
        api.rejects_create("media", 415, multipart=upload)
    large_png = original_png.ljust(5 * 1024 * 1024 + 1, b"\0")
    api.rejects_create("media", 413, multipart=(sample + "-large.png", "image/png", large_png))
    media1 = api.create("media", multipart=(sample + "-blue.png", "image/png", original_png))
    media2 = api.create("media", multipart=(sample + "-orange.png", "image/png", replacement_png))
    for media, original in ((media1, original_png), (media2, replacement_png)):
        check(media["url"].startswith("/uploads/"), "Upload did not receive a public URL")
        _, served = api.request("GET", media["url"])
        check(served == original, "Uploaded image bytes differ")
    print("PASS valid image upload, public delivery and file checks")

    category = api.create("categories", data={"id": sample, "name": sample, "sortOrder": 500})
    article_fields = {
        "slug": sample,
        "title": "CMS 联调测试 " + sample,
        "categoryId": category["id"],
        "summary": "发布与下架测试",
        "content": (
            "<p>静态门户联调验证</p><script>alert(1)</script>"
            '<p><a href="javascript:alert(1)">安全链接测试</a>'
            f'<img src="{media1["url"]}" onerror="alert(1)"></p>'
        ),
        "coverImage": media1["url"],
        "coverAlt": "测试图",
        "tags": ["联调"],
        "status": "draft",
        "publishedAt": today,
        "isFeatured": False,
        "isRecommended": True,
        "isPinned": True,
    }
    api.rejects_create("articles", 400, data={
        **article_fields,
        "content": '<img src="javascript:alert(1)">',
    })
    article = api.create("articles", data=article_fields)
    article_path = resource_path("articles", article["id"])
    public_article = "/api/public/news/" + sample
    api.request("GET", public_article, expected=404)
    api.request("PUT", article_path, data={**article_fields, "status": "published", "publishedAt": "2099-01-01"})
    api.request("GET", public_article, expected=404)
    api.request("PUT", article_path, data={**article_fields, "status": "published"})
    _, published = api.request("GET", public_article)
    check(published["title"] == article_fields["title"], "Published article title differs")
    check(published["coverImage"] == media1["url"], "Published article cover differs")
    check("静态门户联调验证" in published["content"], "Published article lost allowed body text")
    check(not any(fragment in published["content"].lower() for fragment in ("<script", "javascript:", "onerror")),
          "Published article contains executable markup")
    list_path = "/api/public/news?" + urlencode({"category": category["id"], "page": 1, "pageSize": 1})
    _, page = api.request("GET", list_path)
    check(page["page"] == 1 and page["pageSize"] == 1 and page["total"] == 1 and page["items"][0]["id"] == article["id"],
          "Published article pagination or category filtering differs")
    _, recommended = api.request("GET", "/api/public/news/recommended")
    check(any(item["id"] == article["id"] for item in recommended), "Homepage feed missed published recommendation")
    api.request("DELETE", resource_path("media", media1["id"]), expected=409)
    print("PASS draft isolation, scheduling, publication, category pagination, body sanitization and media references")

    job_fields = {
        "title": "CMS 联调岗位 " + sample,
        "departmentName": "联调部门",
        "location": "杭州",
        "employmentType": "全职",
        "salary": "10–15K",
        "responsibilities": "<p>验证门户与管理台联动。</p>",
        "requirements": "<p>熟悉开发流程。</p>",
        "coverImage": media1["url"],
        "status": "draft",
        "publishedAt": today,
        "sortOrder": 500,
    }
    job = api.create("jobs", data=job_fields)
    job_path = resource_path("jobs", job["id"])
    public_job = "/api/public/jobs/" + quote(str(job["id"]), safe="")
    list_jobs = "/api/public/jobs?" + urlencode({"q": sample})
    api.request("GET", public_job, expected=404)
    api.request("PUT", job_path, data={**job_fields, "status": "open"})
    _, opening = api.request("GET", public_job)
    check(opening["title"] == job_fields["title"], "Open job details differ")
    _, jobs = api.request("GET", list_jobs)
    check(jobs["total"] == 1 and jobs["items"][0]["id"] == job["id"], "Open job search missed fixture")
    api.request("PUT", job_path, data={**job_fields, "status": "closed"})
    _, closed = api.request("GET", public_job)
    check(closed["status"] == "closed", "Existing public job URL lost its ended state")
    _, jobs = api.request("GET", list_jobs)
    check(jobs["total"] == 0, "Closed job remains in recruiting search")
    print("PASS job opening, search and ending")

    banner_fields = {
        "kind": "banner",
        "key": sample,
        "title": "CMS 联调横幅 " + sample,
        "subtitle": "横幅副标题",
        "text": "轮换图片测试",
        "imageUrl": media1["url"],
        "imageAlt": "联调图片",
        "href": "/solutions.html",
        "enabled": True,
        "sortOrder": 500,
    }
    banner = api.create("site", data=banner_fields)
    banner_path = resource_path("site", banner["id"])

    def public_banner():
        _, entries = api.request("GET", "/api/public/site")
        return next(entry for entry in entries if entry["key"] == sample)

    check(public_banner()["imageUrl"] == media1["url"], "Public banner missed original image")
    api.request("PUT", banner_path, data={**banner_fields, "imageUrl": media2["url"]})
    updated = public_banner()
    check(updated["imageUrl"] == media2["url"], "Public banner still points to old image")
    _, new_image = api.request("GET", updated["imageUrl"])
    check(new_image == replacement_png, "Replacement banner image differs")
    api.request("PUT", banner_path, data={**banner_fields, "enabled": False})
    disabled = public_banner()
    check(not disabled["enabled"] and not disabled["imageUrl"], "Disabled banner still exposes content")
    print("PASS banner image replacement and visibility")

    api.request("PUT", article_path, data={**article_fields, "status": "offline"})
    api.request("GET", public_article, expected=404)
    _, removed_page = api.request("GET", list_path)
    check(removed_page["total"] == 0 and not removed_page["items"], "Unpublished article remains in the category listing")
    _, recommended = api.request("GET", "/api/public/news/recommended")
    check(all(item["id"] != article["id"] for item in recommended), "Unpublished article remains recommended")
    print("PASS article unpublishing")

    _, inquiry_settings = api.request("GET", "/api/public/inquiries/settings")
    inquiry = {
        "contactName": sample,
        "contactPhone": "13800138000",
        "province": "浙江省",
        "city": "杭州市",
        "district": "上城区",
        "cooperationIntent": "other",
        "companyName": "CMS test",
        "inquiryMessage": "自动化联调记录",
        "privacyAgree": True,
    }
    if inquiry_settings["enabled"]:
        api.request("POST", "/api/public/inquiries", data={**inquiry, "privacyAgree": False}, expected=400)
        _, receipt = api.request("POST", "/api/public/inquiries", data=inquiry, expected=201)
        inquiry_path = resource_path("inquiries", receipt["id"])
        api.cleanup.append(inquiry_path)
        check("contactPhone" not in receipt, "Public submission response exposes contact details")
        _, handled = api.request("PUT", inquiry_path, data={"status": "handled"})
        check(handled["status"] == "handled", "Inquiry status was not updated")
        print("PASS inquiry consent, submission and management")
    else:
        api.request("POST", "/api/public/inquiries", data=inquiry, expected=403)
        print("PASS disabled inquiry setting (submission test skipped)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8765",
                        help="CMS origin of an isolated test instance")
    parser.add_argument("--username", default=os.getenv("CMS_ADMIN_USERNAME", "admin"))
    args = parser.parse_args()
    base = urlsplit(args.base_url)
    if (
        base.scheme not in {"http", "https"}
        or not base.netloc
        or base.path not in {"", "/"}
        or base.username
        or base.password
        or base.query
        or base.fragment
    ):
        parser.error("--base-url must be an HTTP or HTTPS origin")
    password = os.getenv("CMS_ADMIN_PASSWORD")
    if password is None:
        if not sys.stdin.isatty():
            parser.error("Set CMS_ADMIN_PASSWORD to run without an interactive password prompt")
        password = getpass.getpass("CMS administrator password: ")

    api = Api(args.base_url)
    failures = []
    try:
        run(api, args.username, password)
    except (AssertionError, LookupError, OSError, StopIteration, TypeError, ValueError) as error:
        failures.append(f"Verification failed: {error}")
    finally:
        cleanup_problems = api.clear_fixtures()
        failures.extend(f"Cleanup failed: {problem}" for problem in cleanup_problems)
        if api.csrf:
            try:
                api.request("POST", "/api/admin/logout", expected=204)
                api.request("GET", "/api/admin/session", expected=401)
                print("PASS logout and session invalidation")
            except (AssertionError, OSError, ValueError) as error:
                failures.append(f"Logout failed: {error}")
    if failures:
        for failure in failures:
            print(failure, file=sys.stderr)
        return 1
    print("PASS all CMS smoke checks and fixture cleanup")
    return 0


if __name__ == "__main__":
    sys.exit(main())
