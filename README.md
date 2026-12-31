# NFL Props

An iPhone-first page with this season's NFL player stats, projections and prop lines.

- `scripts/build.py` turns free nflverse data into stats and projections.
- `scripts/lines.py` adds DraftKings and FanDuel props from SportsGameOdds. It needs the `SGO_API_KEY` repository secret.
- `scripts/check.py` stops a bad refresh from replacing a good page.
- `scripts/backtest.py` compares the projections with past results.
- `.github/workflows/refresh.yml` runs all of it three times a day and publishes `site/`.

Projections are estimates, not betting advice.
