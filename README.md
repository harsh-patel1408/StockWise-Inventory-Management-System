# StockWise · Sprint 4

A local inventory workspace for one retail store. The catalogue holds products and suppliers. Every receipt, withdrawal or correction is a separate stock movement. Use the dashboard to review low stock and open the supplier directly.

## Start with Docker Desktop or Docker Engine + Compose

From the folder containing compose.yaml:

    docker compose up --build -d
    docker compose ps

Open http://localhost:3000 after the database is healthy and the web service is running. The initial database contains 12 products, 4 suppliers and 17 movements. The dashboard should show 271 units, 5 low-stock products and £2,034.85. MySQL is private to the Compose network. The application is intended for a local staff demonstration with no account login.

    docker compose logs web db
    docker compose stop
    docker compose start

The named volume preserves edits. Initialisation scripts run only on a fresh volume. For a pre-existing Sprint 3 database, back it up and apply db/upgrade-sprint3.sql once before running the new application. Do not re-run the seed on existing records.

## Tests

Node 22.13+ and npm: run npm ci followed by npm test. The default HTTP suite runs the real Express application, Pug and service/repository SQL against an isolated SQLite fixture. The rollback test injects a failed ledger write.

Use a disposable Compose project to exercise MySQL 8.4, real foreign keys and concurrent withdrawals. These tests create stock records and preserve their ledger. Choose a fresh project name and an available port. From a shell with Docker:

    docker compose -p stockwisecheck up -d --build db
    docker compose -p stockwisecheck run --rm web npm run test:mysql

Only the database runs persistently in this test project. The one-off web container starts its own HTTP test server. The run requires the original seed rows. To stop the test project while keeping its volume:

    docker compose -p stockwisecheck down

## Assessment evidence

Start with docs/Sprint4_Report.pdf and docs/story-tracker.csv. Each story retains the issue URL and acceptance criteria from Sprint 2. Check the linked live board against the tested revision and record actual team acceptance. The final assessed code is pulled from the team's GitHub repository. Merge through the existing team workflow, keep real authorship and history, and record the exact final commit and successful MySQL test output.

The repository root is the Sprint 4 application. Earlier implementation and planning material is preserved under prototypes/ and docs/.
