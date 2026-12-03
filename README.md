# Readscape

A personal book discovery and reading-tracking platform: your own digital library, reading journal and a quiet community of fellow readers.

- **Bookshelf first.** Currently Reading, Read, Want to Read and DNF (Did Not Finish) shelves, plus custom shelves you can create, rename and delete. Grid view (covers on shelf ledges) or list view, with sorting by title, author, date added or rating, genre filters and search within a shelf.
- **Reading progress.** You can update your current page, see the percentage, and set start and finish dates. When you mark a book as finished, it moves to Read, records the completion date, counts towards your goal and asks you to rate it.
- **Discovery.** Trending, popular, new releases, personalised recommendations, browsing by genre, and search, all using real data and covers from the [Open Library API](https://openlibrary.org/developers/api).
- **Reviews.** 1–5 star ratings, written reviews (edit, delete, spoiler blur), appreciation likes, average ratings and a rating breakdown.
- **Community.** Public profiles, following, public bookshelves, an activity feed from readers you follow, and recent reviews.
- **Reading challenge.** An annual goal showing your target, completed and remaining books, and a progress bar. It updates automatically.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 19, Vite 7, Tailwind CSS 4, React Router, Lucide icons |
| Backend | Node.js, Express 5, MongoDB with Mongoose 9, JWT auth, bcrypt |
| Data | Open Library API (with caching and a local-database fallback) |

## Getting started

**Requirements:** Node.js 20 or newer. MongoDB is optional for development (see below).

```bash
# 1. Install everything (root, backend and frontend)
npm run install:all

# 2. Configure the API (the defaults work out of the box)
cp backend/.env.example backend/.env

# 3. Run the API (port 5000) and the web app (port 5173) together
npm run dev
```

Open **http://localhost:5173** and create an account.

### Database

- **No MongoDB installed?** Leave `MONGO_URI` empty. The server starts an embedded MongoDB (via `mongodb-memory-server`) and keeps its data in `backend/.data/`, so your library survives restarts. The first start downloads a MongoDB binary, which takes a minute.
- **Own MongoDB or Atlas:** set `MONGO_URI=mongodb://localhost:27017/readscape` (or your Atlas connection string) in `backend/.env`.

### Environment variables (`backend/.env`)

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `5000` | API port |
| `MONGO_URI` | *(empty)* | Empty means the embedded dev database. Required in production. |
| `JWT_SECRET` | dev fallback | **Set a long random string**. Required in production. |
| `JWT_EXPIRES_IN` | `7d` | Session length |
| `CLIENT_URL` | `http://localhost:5173` | Allowed CORS origin in production |

The frontend proxies `/api` to `localhost:5000` in development. For a separately hosted API, build the frontend with `VITE_API_URL=https://your-api.example.com/api`.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API and web app with live reload |
| `npm test` | Backend integration tests (in-memory MongoDB) |
| `npm run build` | Production build of the frontend into `frontend/dist` |
| `npm start` | Start the API in production mode |

## Project structure

```
readscape/
├── backend/
│   ├── src/
│   │   ├── config/        env + database connection (embedded DB fallback)
│   │   ├── models/        User, Book, UserBook, Review, CustomShelf,
│   │   │                  ReadingChallenge, Follow, Activity
│   │   ├── services/      openLibrary (API client + cache), bookService, activityService
│   │   ├── controllers/   auth, books, shelf, customShelf, review, challenge, user
│   │   ├── middleware/    JWT auth, error handling
│   │   ├── routes/        REST routes under /api
│   │   └── utils/         genres, HTTP errors
│   └── tests/             end-to-end journey tests
└── frontend/
    └── src/
        ├── context/       Auth, Toast, Confirm dialog, Shelf (global shelf state + progress modal)
        ├── components/
        │   ├── layout/    sidebar, top bar, mobile nav
        │   ├── books/     BookCover, BookCard/Row, ShelfButton, ProgressModal, ReviewForm/Card, GoalCard…
        │   ├── ui/        Modal, Popover, StarRating, ProgressBar, Skeleton, EmptyState…
        │   └── decor/     hand-drawn SVG bows, botanical sprigs, book stacks, teacup
        ├── pages/         Home, Bookshelf, Discover, BookDetail, Community, Profile, Auth
        └── lib/           API client, hooks, helpers
```

## Data model

- **Book** stores one canonical record per Open Library work (`olId`). Shelves, reviews and activities all reference it, so book data is never duplicated per user. Missing details (description, page count, genres) are filled in from Open Library in the background.
- **UserBook** is a book on a user's shelf, with `status` (`reading` | `read` | `want`), current page, total pages, and start and finish dates. A unique index on `(user, book)` prevents duplicates; adding a shelved book again *moves* it instead.
- **CustomShelf** is a user-named collection (case-insensitive unique per user) of books.
- **Review** holds one per user per book: rating 1–5, body, spoiler flag and likes.
- **ReadingChallenge** stores the yearly target. The completed count is *derived* from books finished that year, so it is always accurate.
- **Follow** and **Activity** power the community feed. Frequent progress updates are merged into a single activity.

## API overview

All routes are under `/api`. 🔒 means a JWT is required (`Authorization: Bearer <token>`).

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` 🔒 |
| Books | `GET /books/search?q=`, `/books/trending`, `/books/popular`, `/books/new`, `/books/recommended` 🔒, `/books/genres`, `/books/genre/:slug`, `/books/:olId` |
| Shelf 🔒 | `GET /shelf?status=&q=&genre=&sort=`, `GET /shelf/summary`, `GET /shelf/index`, `GET /shelf/book/:olId`, `POST /shelf`, `PATCH /shelf/:id`, `DELETE /shelf/:id` |
| Custom shelves 🔒 | `GET/POST /custom-shelves`, `PATCH/DELETE /custom-shelves/:id`, `GET/POST /custom-shelves/:id/books`, `DELETE /custom-shelves/:id/books/:olId` |
| Reviews | `GET /reviews/book/:olId`, `PUT /reviews/book/:olId` 🔒, `DELETE /reviews/:id` 🔒, `POST /reviews/:id/like` 🔒, `GET /reviews/recent` |
| Challenge 🔒 | `GET /challenge?year=`, `PUT /challenge` |
| Community 🔒 | `GET /users?q=`, `GET /users/:username` (+ `/shelf`, `/reviews`, `/activity`, `/followers`, `/following`), `POST/DELETE /users/:username/follow`, `PATCH /users/me`, `GET /activity/feed`, `GET /activity/me` |

## Real spine photographs

The bookshelf shows **photographs of each book's real spine** wherever one can be found. Books are looked up once in the background and the results are cached on the book record:

1. **Edition.** The ISBN-13/10, publisher and year are resolved from the edition whose cover you see (Open Library), then Google Books' English edition, then other Open Library editions. You can change the edition on any book's page.
2. **Search.** Photos are searched with [SerpApi](https://serpapi.com) (Google Images, free plan of 250 searches a month), then [Openverse](https://openverse.org) (free, openly licensed photos).
3. **Verification.** Google Gemini (free tier) checks each candidate against the edition's cover. A photo is accepted only if it's a genuine photograph, the spine is visible, the title on the spine matches, and a box can be drawn around exactly one spine.
4. **Display.** The photo is cropped to that one spine, and rotated if needed for upright or stacked books. The source is credited in the hover card and on the book page.

When no authentic photo is found, the book is shown with a **plain spine in the main colour of its front cover** (no lettering or artwork); hover over it to see which book it is. On any book's page you can mark an image as wrong (it's never used again), search again, or paste your own photo.

Add these to `backend/.env` (all three have free tiers; without `GEMINI_API_KEY` spine search is switched off):

| Variable | Where to get it |
|---|---|
| `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com) → API keys |
| `GOOGLE_BOOKS_API_KEY` | Google Cloud console → enable *Books API* → Credentials → API key |
| `SERPAPI_KEY` | [serpapi.com](https://serpapi.com) → free plan (optional; Openverse is used without it) |

Optional tuning: `SPINE_DAILY_LIMIT` (books processed per day, default 80), `SERPAPI_RESERVE` (searches kept spare each month, default 10), `GEMINI_MODEL`.

## Reading stats

The **Reading stats** page (`/stats`) is worked out live from your shelf, so it is always up to date: books and pages for each month, top genres and authors, average book length and rating, your longest, shortest and best-loved reads, progress towards your yearly goal, and a **year in review** card you can save as a picture. A book counts towards the year you finished it; pick any year from the list at the top.

## Half stars, notes and quotes

Ratings go up in **half stars** (click the left half of a star for half, the right half for a whole one). On every book page, **My journal & quotes** holds a private journal (as many dated entries as you like, each with an optional page number and mood tags such as "Cried", "Obsessed" or "Slow start" (or your own), so you can record how you felt along the way) and any number of favourite quotes with an optional page number; all your quotes are collected under **Profile → Quotes**. Journal entries and quotes are private: every request is limited to the signed-in reader, and they never appear on a public profile or in the activity feed. They are included in the library backup. Readers' half-star ratings are counted with the whole star above in the rating summary.

## Author pages

Click an author's name — on a book page, in the list view, in the hover card on your shelf, or in your top authors — to open their page: portrait, biography, birth and death dates, best-known work, main subjects and links (from Open Library), their most popular books, and the books of theirs on your own shelves. If Open Library is slow or down, their books still appear from Google Books.

## Books you read a while ago

Choosing **Read** for a book asks when you finished it: just now, on a certain day, or "a while ago". A book read long ago keeps its own date, or no date at all, so it doesn't count as read today: it stays out of this year's goal, the reading stats for the year and the recent-activity feed, but it still appears on your Read shelf and in your all-time totals. You can change this later with **Edit reading dates** on the book's page.

**My journal** (in the sidebar, or the picture menu on phones) collects every entry across all your books, grouped by month, with search and filters by mood and book.

## Importing from Goodreads

On Goodreads, open **My Books → Import and export → Export Library** and download the CSV. In Readscape, click **Import** on My Bookshelf (or on your Profile) and choose the file. Books are matched by ISBN, then by title and author; anything that can't be matched confidently is listed rather than guessed. Shelves, dates read, page counts, read count, ratings, reviews and your other shelves (as custom shelves) come across. Books already in your library aren't changed.

## Backing up your library

**Backup file (easiest).** Go to **Profile → Back up your library → Download backup**. The file holds your shelves, progress, reviews, custom shelves, goals and profile (never your password). Keep a copy somewhere other than this computer. **Restore** loads it into your account, or a new one; it adds and updates but never deletes.

**Online database (MongoDB Atlas, free tier).** This keeps the live database off your laptop.

1. Create a free cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas), add a database user with a strong password, and allow your IP address under *Network Access*.
2. Choose *Connect → Drivers* and copy the connection string, putting your password into it.
3. Add it to `backend/.env` as `ATLAS_URI=...` (never commit or share it).
4. Stop the app, then run `npm run copy-to-atlas`. It only reads your local data.
5. Set `MONGO_URI` in `backend/.env` to the same string with `/readscape` before the `?`, and start the app.

## Design system

Readscape uses only four palette colours, plus tints of each:

| Token | Hex | Used for |
|---|---|---|
| Cocoa Rose (`cocoa`) | `#684F48` | Text, headings, primary buttons, icons |
| Winter Mist (`mist`) | `#D6E9ED` | Soft sections, selected states, shelf cards |
| Silver Veil (`silver`) | `#93A8AD` | Progress bars, secondary accents, leaves |
| Creamy Oat (`oat`) | `#F9E7C7` | Backgrounds and warm surfaces |

Headings use *Cormorant Garamond* and body text uses *DM Sans*. Both are bundled locally via Fontsource. Tokens live in `frontend/src/index.css` (`@theme`).

## Testing

`npm test` runs the main user journeys against a throwaway in-memory database:

sign up / log in / protected routes → shelving and duplicate prevention → progress, finishing a book, completion date and reading goal → reviews (create, edit, like, delete, permissions) → custom shelves → follows, public and private profiles → removing books.

## Troubleshooting

- **Windows "Application Control policy has blocked this file" during `vite`:** Readscape uses Vite 7 (Rollup/esbuild) because some Windows security policies block Vite 8's native `rolldown` binary.
- **The book catalogue is slow or unavailable:** search switches to Google Books automatically if Open Library takes more than 5 seconds or fails (set `GOOGLE_BOOKS_API_KEY` in `backend/.env`). Open Library is occasionally slow. Discovery falls back to books already in your Readscape database, and book pages use their stored copy.
