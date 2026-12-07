"""Lightweight `stdio` <-> Streamable HTTP JSON-RPC bridge for desktop MCP clients.

Usage:
    python -m app.modules.mcp.stdio_bridge --url http://localhost:8000/api/v1/mcp --token <token>
"""

import argparse
import json
import os
import sys
from typing import Any, TextIO

import httpx

DEFAULT_MCP_URL = "http://localhost:8000/api/v1/mcp"


def _forward_one_line(
    line: str,
    *,
    client: httpx.Client,
    url: str,
    headers: dict[str, str],
) -> str | None:
    stripped = line.strip()
    if not stripped:
        return None

    rpc_id: Any = None
    try:
        parsed = json.loads(stripped)
        if isinstance(parsed, dict):
            rpc_id = parsed.get("id")
    except json.JSONDecodeError:
        return json.dumps(
            {
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": -32700, "message": "Parse error: invalid JSON on stdin."},
            },
            ensure_ascii=False,
        )

    try:
        resp = client.post(url, headers=headers, content=stripped.encode("utf-8"))
        if resp.status_code == 202 or not resp.content.strip():
            return None
        if resp.status_code >= 400:
            return json.dumps(
                {
                    "jsonrpc": "2.0",
                    "id": rpc_id,
                    "error": {
                        "code": -32000,
                        "message": f"Upstream HTTP {resp.status_code}",
                    },
                },
                ensure_ascii=False,
            )
        body = resp.json()
        return json.dumps(body, ensure_ascii=False)
    except (httpx.HTTPError, ValueError) as exc:
        return json.dumps(
            {
                "jsonrpc": "2.0",
                "id": rpc_id,
                "error": {
                    "code": -32000,
                    "message": f"MCP stdio bridge transport error: {type(exc).__name__}",
                },
            },
            ensure_ascii=False,
        )


def run_stdio_bridge(
    stdin: TextIO,
    stdout: TextIO,
    *,
    url: str,
    token: str,
    transport: httpx.BaseTransport | None = None,
    timeout: float = 30.0,
) -> int:
    """Read newline-delimited JSON-RPC from `stdin` and write responses to `stdout`."""
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    with httpx.Client(timeout=timeout, transport=transport) as client:
        for raw_line in stdin:
            out_line = _forward_one_line(raw_line, client=client, url=url, headers=headers)
            if out_line is not None:
                stdout.write(out_line + "\n")
                stdout.flush()
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="corbenix-mcp-stdio",
        description="Bridge newline-delimited stdio JSON-RPC to Corbenix Streamable HTTP MCP.",
    )
    parser.add_argument(
        "--url",
        default=os.environ.get("CORBENIX_MCP_URL", DEFAULT_MCP_URL),
        help="Corbenix MCP HTTP endpoint (default: $CORBENIX_MCP_URL or http://localhost:8000/api/v1/mcp)",
    )
    parser.add_argument(
        "--token",
        default=os.environ.get("CORBENIX_API_TOKEN", ""),
        help="Bearer API token (default: $CORBENIX_API_TOKEN)",
    )
    args = parser.parse_args(argv)
    if not str(args.token).strip():
        sys.stderr.write("Error: Bearer token required via --token or CORBENIX_API_TOKEN.\n")
        return 2
    return run_stdio_bridge(
        sys.stdin,
        sys.stdout,
        url=str(args.url).strip(),
        token=str(args.token).strip(),
    )


if __name__ == "__main__":
    raise SystemExit(main())
