# GATE General Aptitude — Non-CSE Mock Practice

Daily 10-question mock practice app built from **71 unique, non-CSE GATE General Aptitude papers (710 questions)** spanning **2013–2026**, with all CSE sessions and overlapping sets excluded.

## Features
- **71 unique non-CSE papers** (10 questions / 15 marks each)
- **GATE-authentic mock UI:** 15/20/25-minute countdown timer, question palette (Answered / Not Answered / Marked for Review), MCQ + NAT numeric keypad
- **Official GATE marking:** `+1 / -0.33` (Q1–Q5), `+2 / -0.67` (Q6–Q10), `0` for unattempted or NAT wrong, full support for `MTA` and multi-key (`B OR C`) answers
- **Built-in GATE Scientific Calculator** (floating & draggable, Deg/Rad, memory keys, trig/log/powers)
- **Local Progress & Mistake Drill:** Tracks solved papers, scores, accuracy, daily streak, and bookmarked/wrong questions in `localStorage` with JSON export/import

## Run Locally
Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Deploy on GitHub Pages
1. Initialize and push to GitHub (raw PDFs in `data/raw_keys/`, `data/raw_qps/`, and `notes/` are excluded via `.gitignore`):
   ```bash
   git init
   git add .
   git commit -m "Add GATE non-CSE General Aptitude mock practice app"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. In your GitHub repository: **Settings → Pages → Build and deployment**:
   - Source: **Deploy from a branch**
   - Branch: **main** / **`/ (root)`** → **Save**
3. Your app will be live at `https://<your-username>.github.io/<your-repo>/`.
