async def test_health_ok(client):
    r = await client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "db": True}


async def test_spa_fallback(tmp_path, monkeypatch):
    import httpx

    from lis.core.config import get_settings
    from lis.main import create_app

    (tmp_path / "index.html").write_text("<!doctype html><title>LIS</title>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log(1)")
    monkeypatch.setattr(get_settings(), "frontend_dist", str(tmp_path))
    app = create_app()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/registrasi")
        assert r.status_code == 200 and "<title>LIS</title>" in r.text
        assert (await c.get("/assets/app.js")).text == "console.log(1)"
        r = await c.get("/api/v1/tidak-ada")
        assert r.status_code == 404 and r.headers["content-type"].startswith("application/json")
        assert (await c.get("/api/v1/health")).json()["status"] == "ok"
