"""Comedy Harness Python SDK (standard library only, Python 3.9+).

Connects to a local Comedy Harness server using the per-instance bearer token
file in DATA/sdk-token (no third-party packages required).
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Union
from urllib import error as urllib_error
from urllib import parse as urllib_parse
from urllib import request as urllib_request


class ComedyError(RuntimeError):
    """Raised when the Comedy Harness server returns an error response."""

    def __init__(self, message: str, status: int = 0, body: Any = None) -> None:
        super().__init__(message)
        self.status = status
        self.body = body


def default_data_dir() -> Path:
    env_dir = os.environ.get("COMEDY_DATA")
    if env_dir:
        return Path(env_dir).expanduser().resolve()
    if sys.platform == "win32":
        app_data = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        return Path(app_data) / "Comedy Harness"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Comedy Harness"
    xdg = os.environ.get("XDG_CONFIG_HOME") or str(Path.home() / ".config")
    return Path(xdg) / "Comedy Harness"


def read_sdk_token(
    token: str = "",
    token_file: Union[str, os.PathLike[str], None] = None,
    data_dir: Union[str, os.PathLike[str], None] = None,
) -> str:
    if token:
        return token.strip()
    explicit: List[Path] = []
    if token_file:
        explicit.append(Path(token_file).expanduser().resolve())
    if data_dir:
        explicit.append(Path(data_dir).expanduser().resolve() / "sdk-token")
    for path in explicit:
        try:
            raw = path.read_text(encoding="utf-8").strip()
            if raw:
                return raw
        except OSError:
            continue
    env_tok = os.environ.get("COMEDY_SDK_TOKEN", "").strip()
    if env_tok:
        return env_tok
    try:
        raw = (default_data_dir() / "sdk-token").read_text(encoding="utf-8").strip()
        if raw:
            return raw
    except OSError:
        pass
    return ""


def _iter_sse(resp: Any) -> Iterator[Dict[str, Any]]:
    event_name = ""
    event_id = ""
    data_lines: List[str] = []

    def flush() -> Optional[Dict[str, Any]]:
        nonlocal event_name, event_id, data_lines
        if not data_lines:
            event_name = ""
            event_id = ""
            return None
        raw = "\n".join(data_lines)
        ev_type = event_name
        ev_id = event_id
        event_name = ""
        event_id = ""
        data_lines = []
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                if "type" not in parsed and ev_type:
                    parsed["type"] = ev_type
                if "seq" not in parsed and ev_id.isascii() and ev_id.isdigit():
                    parsed["seq"] = int(ev_id)
                return parsed
            return {"type": ev_type or "message", "data": parsed}
        except json.JSONDecodeError:
            return {"type": ev_type or "message", "data": raw}

    try:
        while True:
            raw_line = resp.readline()
            if not raw_line:
                break
            line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
            if line == "":
                ev = flush()
                if ev is not None:
                    yield ev
                continue
            if line.startswith(":"):
                continue
            if ":" in line:
                field, val = line.split(":", 1)
                if val.startswith(" "):
                    val = val[1:]
            else:
                field, val = line, ""
            if field == "event":
                event_name = val
            elif field == "id":
                event_id = val
            elif field == "data":
                data_lines.append(val)
        tail = flush()
        if tail is not None:
            yield tail
    finally:
        try:
            resp.close()
        except Exception:
            pass


class ComedyClient:
    """Synchronous stdlib-only client for the local Comedy Harness SDK API."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        token: str = "",
        token_file: Union[str, os.PathLike[str], None] = None,
        data_dir: Union[str, os.PathLike[str], None] = None,
        timeout: Optional[float] = 300.0,
    ) -> None:
        port = os.environ.get("COMEDY_PORT", "7777")
        self.base_url = (base_url or f"http://127.0.0.1:{port}").rstrip("/")
        self.token = read_sdk_token(token=token, token_file=token_file, data_dir=data_dir)
        self.timeout = timeout
        if not self.token:
            raise ComedyError(
                "No Comedy Harness SDK token found. Pass token, token_file, or data_dir, "
                "or set COMEDY_SDK_TOKEN."
            )

    def _headers(self, extra: Optional[Dict[str, str]] = None) -> Dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    def _open(
        self,
        pathname: str,
        method: str = "GET",
        body: Optional[Dict[str, Any]] = None,
        headers: Optional[Dict[str, str]] = None,
        timeout: Optional[float] = None,
    ) -> Any:
        url = f"{self.base_url}{pathname}"
        data = None
        req_headers = self._headers(headers)
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            req_headers["Content-Type"] = "application/json"
        req = urllib_request.Request(url, data=data, headers=req_headers, method=method)
        eff_timeout = self.timeout if timeout is None else timeout
        try:
            return urllib_request.urlopen(req, timeout=eff_timeout)
        except urllib_error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace") if exc.fp else ""
            parsed: Any = None
            try:
                parsed = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                parsed = None
            msg = (
                (parsed.get("error") or parsed.get("message"))
                if isinstance(parsed, dict)
                else None
            ) or raw or f"HTTP {exc.code}"
            raise ComedyError(str(msg), status=exc.code, body=parsed if parsed is not None else raw) from None
        except urllib_error.URLError as exc:
            raise ComedyError(f"Could not reach Comedy Harness at {url}: {exc.reason}") from None

    def _request(
        self,
        pathname: str,
        method: str = "GET",
        body: Optional[Dict[str, Any]] = None,
        expect_text: bool = False,
        accept: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> Any:
        extra = {"Accept": accept} if accept else None
        resp = self._open(pathname, method=method, body=body, headers=extra, timeout=timeout)
        try:
            raw = resp.read().decode("utf-8", errors="replace")
            if expect_text:
                return raw
            ct = resp.headers.get("Content-Type", "")
            if "application/json" in ct:
                return json.loads(raw) if raw else {}
            return raw
        finally:
            resp.close()

    def info(self) -> Dict[str, Any]:
        return self._request("/api/sdk/info")

    def list_sessions(self) -> List[Dict[str, Any]]:
        res = self._request("/api/sdk/sessions")
        return list(res.get("sessions", [])) if isinstance(res, dict) else []

    def get_session(self, session_id: str) -> Dict[str, Any]:
        sid = urllib_parse.quote(session_id, safe="")
        return self._request(f"/api/sdk/sessions/{sid}")

    def create_session(
        self,
        *,
        session_id: Optional[str] = None,
        title: Optional[str] = None,
        workspace: Optional[str] = None,
        model: Optional[Union[str, Dict[str, str]]] = None,
        mode: Optional[str] = None,
        effort: Optional[str] = None,
        permission: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {}
        if session_id:
            payload["id"] = session_id
        if title is not None:
            payload["title"] = title
        if workspace is not None:
            payload["workspace"] = workspace
        if model is not None:
            payload["model"] = model
        if mode is not None:
            payload["mode"] = mode
        if effort is not None:
            payload["effort"] = effort
        if permission is not None:
            payload["permission"] = permission
        return self._request("/api/sdk/sessions", method="POST", body=payload)

    def delete_session(self, session_id: str) -> Dict[str, Any]:
        sid = urllib_parse.quote(session_id, safe="")
        return self._request(f"/api/sdk/sessions/{sid}", method="DELETE")

    def prompt(
        self,
        session_id: str,
        prompt_text: str,
        *,
        model: Optional[str] = None,
        mode: Optional[str] = None,
        effort: Optional[str] = None,
        permission: Optional[str] = None,
        workspace: Optional[str] = None,
    ) -> Iterator[Dict[str, Any]]:
        """Send a prompt and yield SSE events as they arrive."""
        sid = urllib_parse.quote(session_id, safe="")
        payload: Dict[str, Any] = {"prompt": str(prompt_text), "stream": True}
        if model:
            payload["model"] = model
        if mode:
            payload["mode"] = mode
        if effort:
            payload["effort"] = effort
        if permission:
            payload["permission"] = permission
        if workspace:
            payload["workspace"] = workspace
        resp = self._open(
            f"/api/sdk/sessions/{sid}/prompt",
            method="POST",
            body=payload,
            headers={"Accept": "text/event-stream"},
        )
        return _iter_sse(resp)

    def prompt_sync(
        self,
        session_id: str,
        prompt_text: str,
        *,
        model: Optional[str] = None,
        mode: Optional[str] = None,
        effort: Optional[str] = None,
        permission: Optional[str] = None,
        workspace: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Send a prompt and wait for the complete response."""
        sid = urllib_parse.quote(session_id, safe="")
        payload: Dict[str, Any] = {"prompt": str(prompt_text), "stream": False}
        if model:
            payload["model"] = model
        if mode:
            payload["mode"] = mode
        if effort:
            payload["effort"] = effort
        if permission:
            payload["permission"] = permission
        if workspace:
            payload["workspace"] = workspace
        return self._request(f"/api/sdk/sessions/{sid}/prompt", method="POST", body=payload)

    def steer(self, session_id: str, message: str, *, mode: str = "steer") -> Dict[str, Any]:
        sid = urllib_parse.quote(session_id, safe="")
        return self._request(
            f"/api/sdk/sessions/{sid}/steer",
            method="POST",
            body={"message": str(message), "mode": mode},
        )

    def cancel(self, session_id: str) -> Dict[str, Any]:
        sid = urllib_parse.quote(session_id, safe="")
        return self._request(f"/api/sdk/sessions/{sid}/cancel", method="POST", body={})

    def stream_events(self, session_id: str, *, since: int = 0) -> Iterator[Dict[str, Any]]:
        sid = urllib_parse.quote(session_id, safe="")
        qs = f"?since={int(since)}" if since else ""
        resp = self._open(
            f"/api/sdk/sessions/{sid}/events{qs}",
            method="GET",
            headers={"Accept": "text/event-stream"},
        )
        return _iter_sse(resp)

    def approve(
        self,
        session_id: str,
        request_id: str,
        *,
        allow: bool = True,
        always: bool = False,
        behavior: Optional[str] = None,
    ) -> Dict[str, Any]:
        sid = urllib_parse.quote(session_id, safe="")
        body: Dict[str, Any] = {
            "id": str(request_id),
            "behavior": behavior if behavior is not None else ("allow" if allow else "deny"),
            "always": bool(always),
        }
        return self._request(f"/api/sdk/sessions/{sid}/approve", method="POST", body=body)

    def list_checkpoints(self, session_id: str) -> List[Dict[str, Any]]:
        sid = urllib_parse.quote(session_id, safe="")
        res = self._request(f"/api/sdk/sessions/{sid}/checkpoints")
        return list(res.get("checkpoints", [])) if isinstance(res, dict) else []

    def rewind(
        self,
        session_id: str,
        *,
        turn: Optional[str] = None,
        file: Optional[str] = None,
        dry_run: bool = False,
        force: bool = False,
    ) -> Dict[str, Any]:
        sid = urllib_parse.quote(session_id, safe="")
        body: Dict[str, Any] = {"dryRun": bool(dry_run), "force": bool(force)}
        if turn is not None:
            body["turn"] = turn
        if file is not None:
            body["file"] = file
        return self._request(f"/api/sdk/sessions/{sid}/rewind", method="POST", body=body)

    def export_session(
        self,
        session_id: str,
        *,
        fmt: str = "json",
        sanitize: bool = False,
    ) -> Union[Dict[str, Any], str]:
        sid = urllib_parse.quote(session_id, safe="")
        params = {"format": fmt}
        if sanitize:
            params["sanitize"] = "1"
        qs = urllib_parse.urlencode(params)
        is_md = fmt.lower() in ("md", "markdown")
        return self._request(
            f"/api/sdk/sessions/{sid}/export?{qs}",
            expect_text=is_md,
            accept="text/markdown" if is_md else "application/json",
        )

    # camelCase aliases matching the JS SDK
    createSession = create_session
    listSessions = list_sessions
    getSession = get_session
    deleteSession = delete_session
    streamEvents = stream_events
    exportSession = export_session
    listCheckpoints = list_checkpoints
    promptSync = prompt_sync
