<p align="center"><img src="src/app/icon.svg" width="72" alt=""></p>

# SoloHire

[![CI](https://github.com/Avalanche322/solohire/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Avalanche322/solohire/actions/workflows/ci.yml)

A job-search app for one person, running on your own computer. It collects postings from four job sites, shows how well your profile fits each one, writes a resume and a cover letter for it with Claude, and follows every application from draft to offer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.webp">
  <img src="docs/screenshots/dashboard.webp" alt="The dashboard: a funnel from sent to accepted, suggested postings with their fit, and charts by week">
</picture>

<sub>All people, companies and postings in the screenshots are made up.</sub>

## What it does

### Finds postings and scores them

Saved searches collect from DOU, Djinni, LinkedIn and Indeed into one list, with duplicates joined. The score explains itself: what the posting asks for, which lines of your profile show it, and what is missing.

![The list of postings beside one posting with its score of 88, split into requirements, level and place](docs/screenshots/jobs.webp)

### Writes a resume and a cover letter for each job

Claude works only from the facts in your profile, and the app points out numbers, names and technologies that aren't there. Change the text by hand or in the chat, then download a PDF in one of three designs.

![A resume for the posting, with a chat beside it for asking Claude to change it](docs/screenshots/apply.webp)

### Follows your applications

Drag a card from draft to sent, interview and offer; the board scrolls along at its sides. Each application keeps its history, its reminder and the versions of the documents you sent.

![The board of applications in columns: draft, sent, screening and interview](docs/screenshots/applications.webp)

## Built with

Next.js 16, React 19, TypeScript, PostgreSQL with Prisma, Tailwind CSS with shadcn/ui, and the Claude Agent SDK. PDFs are printed by Google Chrome through Playwright. Tests run on Vitest.

## Start

You need Node 24 or newer, Docker, Google Chrome, and a Claude subscription for scoring and writing. Collecting postings and the board work without Claude.

1. Get the code and install:

   ```bash
   git clone https://github.com/Avalanche322/solohire.git
   cd solohire
   npm install
   ```

2. Copy `.env.example` to `.env.local` and choose a database password of letters and digits. It appears three times.
3. Start the database and create its tables:

   ```bash
   npm run db:up
   npm run db:migrate
   ```

4. Build and start the app, then open http://localhost:3000

   ```bash
   npm run build
   npm start
   ```

5. Fill in your profile, or import it from a resume, and create a search.

While working on the code, use `npm run dev` instead of step 4.

### Keys

All of them go in `.env.local`, which git ignores, and each is optional. Restart the app after changing it.

| Key | What for | Where to get it |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | scoring, writing, the chat, importing a resume | run `claude setup-token`; `npm run check:claude` checks it with one small request |
| `APIFY_TOKEN` | LinkedIn postings, through the Fantastic.jobs actor | [Apify](https://apify.com); its free plan gives $5 a month, about 1,000 postings |
| `THEIRSTACK_API_KEY` | Indeed postings | [TheirStack](https://theirstack.com); its free plan gives 350 postings a month |

DOU and Djinni need no key. The services' plans are as of December 2026 and may change.

## Your data

- Everything is stored in PostgreSQL on your computer. The app has no accounts and no password, and listens on 127.0.0.1 only, so **don't put it on a public server**.
- Scoring and writing send Anthropic the posting and your profile without your name, email, phone and links. Importing a resume sends its whole text.
- Apify and TheirStack get job titles, left-out words and companies, country, languages, dates and the numbers of postings already received. Nothing from your profile goes to them.
- Collecting follows robots.txt and spaces out its requests. You are responsible for following the terms of the sites and services you use.

## How postings are collected

A search has job titles and, if you like, technologies. Sites are asked for the titles exactly as you type them, so add every spelling you want; **Suggest titles** asks Claude for other names of the same jobs. DOU and Djinni can be asked for the technologies instead, and a posting still has to match one of the titles.

| Site | How | How often |
|---|---|---|
| DOU | its RSS feeds | every 4 hours |
| Djinni | its RSS feeds, and its public search pages for company and salary | every 4 hours |
| LinkedIn | one request to Apify with all the search's titles, for the last hours the search names; up to 200 postings a check | once a day at an hour set in Settings |
| Indeed | the same through TheirStack, by day rather than hour and with its own age, 4 days by default, as its postings reach TheirStack days late; up to 125 postings a check | once a day at the same hour |

One job posted many times, as companies do for each city, is shown and counted once. A company's postings are one job when their titles are the same and their descriptions share at least 80% of their words, or 95% under different titles; until a description is read, the same title is enough. Open the card to see them all, with their places, levels and pay. Whatever you do with one goes for all: Save, Dismiss and Apply move the whole card, a copy found later goes where the others are, and the card is scored once. The Searches page says how many of a check's finds were new and how many were duplicates. When a service's monthly quota is used up, its line on the Searches page says so and it goes on after the renewal.

This happens only while the app runs; what was missed is caught up at the next start. Requests are spaced out and follow robots.txt. A site that refuses is left alone until the next try.

### Words to leave out

A search can leave out words such as "Java" or "PHP". Any word hides postings that have it in the title. For C#/.NET, Java, PHP, WordPress, C++, Go, Kotlin, Scala and Ruby the posting's text is read too: a job that needs the technology is hidden, and one that only mentions it, as a nice-to-have for example, stays with a "Mentions" note. This is done by rules in the code, without Claude. Hidden postings are under Jobs, Left out, with the reason, and you can keep any of them.

## How a posting is scored

1. Claude lists what the posting asks for, with the posting's own words for each point. A point whose words aren't in the posting is shown but not counted.
2. Claude compares the points with your profile and names the profile lines that show each one. A match without such a line counts as none.
3. In the same step Claude judges the job's level and place against the job wishes in your profile (levels, ways of working, places).
4. The app works out the score itself. Requirements give 70 points: required points weigh 3, nice-to-haves 1, a partial match counts half. Level and place give 15 each, and count only when your wishes say something about them. A missing required point caps the score at 69, two or more at 49; a level two steps off caps it at 69, a place you can't work in at 49.
5. The comparison also gives a short summary: what the role is, up to three things in your profile that speak for you, and up to three that are missing. The app drops a strength the comparison didn't confirm and a gap your profile fills. Scores from before this have no summary until you press "Score again".

Nothing is scored by itself: press "Score this posting", or "Score 20 newest" for the postings the list shows. When the Claude plan's limit is used up, scoring waits and goes on after the reset. The models are chosen in Settings.

## How documents are written

- Jobs, dates, education and contact details are copied from your profile. Claude writes the headline, the summary, the points under each job and the letter's text, and picks the skills and projects. A resume point that doesn't name facts of the same job is dropped.
- Job titles start as they are in your profile. You can change one in a resume by hand or in the chat; the profile keeps its own.
- A job's dates and the languages can be changed by hand too, for one resume only.
- A resume can't be downloaded while one of its jobs has no points.
- The apply page lists numbers, names and technologies that aren't in your profile. It can't judge what a sentence means, so read the text before you send it.
- In the chat beside a document you can ask Claude to change it, or ask about the job: paste a question from an application form and it writes an answer from your profile, and says what only you can add. Parts you don't ask about stay word for word, your own edits included, and new resume points have to name facts of the same job too. Each message is one request to your Claude plan.
- Every change is a new version, and any earlier one can be restored.

## Applications

The dashboard follows one period for everything on it. An application belongs to the period it was sent in (a draft: started in). The funnel counts how far each one got, also when it was rejected later; moving a card back takes the later stages off. "Answers" counts what happened in the period, so it includes applications sent earlier. New positions go by the date the site gives.

"Apply" on a posting puts it on the board as a draft, has the resume, the letter and the score made if they're missing (up to four requests to your Claude plan), and opens the apply page: the resume with a chat, editing by hand, the cover letter and the fit. Move a card by dragging it or with its “···” menu; a card opens the apply page, and "Reminder and history" in its menu is where you can also give the day of a move. Sending remembers which versions of the resume and letter were current. Reminders show on the home page and the board, only inside the app.

"Export everything" in Settings gives one JSON file. `npm run db:backup` makes a copy the database can be restored from:

```bash
docker compose --env-file .env.local exec -T db pg_restore -U jobdesk -d jobdesk --clean --if-exists < backups/FILE.dump
```

## Commands

| | |
|---|---|
| `npm test` | tests, in the separate `jobdesk_test` database |
| `npm run test:e2e` | builds the app and clicks through it in Google Chrome, on port 3001 with a database of its own, an invented Claude and no requests to the job sites |
| `npm run lint`, `npm run typecheck` | code checks |
| `npm run test:live -- golang` | reads the real sites and saves nothing |
| `npm run check:claude` | one small request to Claude |
| `npm run check:scoring -- haiku` | scores three collected postings against an invented profile and saves nothing |
| `npm run check:writing -- sonnet` | writes a resume and a letter from an invented profile and saves nothing |
| `npm run db:backup` | writes a database dump to `backups/` |

GitHub Actions runs lint, types, the build and both sets of tests on every pull request and every push to `main`, without any keys.

## Where things are

- `src/sources`: one file per site, plus duplicates, saving and manual links. A site you read only on your own computer goes in `src/sources/local/`, which git ignores
- `src/jobs`: the background queue and the schedule
- `src/ai`: Claude and what it's asked to do
- `src/domain`: the profile, the score and the fact check, without AI or network
- `src/documents`: how a resume and a letter look, and their PDFs
- `src/applications`: statuses, history, days and the dashboard's numbers
- `e2e`: the tests in the browser, desktop only; `fake-claude.mjs` stands in for Claude
- `src/components/ui`: shadcn/ui components; colors for both themes are in `src/app/globals.css`
- `src/postings`: the list and its filters
- `src/app`: screens

## License

[MIT](LICENSE) © 2026 Vadym Skliarov
