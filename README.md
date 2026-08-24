# 📋 Smart Resume Screener

An intelligent, local-first talent screening and candidate evaluation platform. Parses PDF and text resumes, extracts structured candidate profiles, performs algorithmic fit scoring against job descriptions, and provides visual analytics—**all 100% locally with zero external API dependencies or costs**.

---

## ✨ Features

- 📄 **Batch PDF & Text Ingestion**: Upload multiple PDF resumes simultaneously (via `pdf2json` stream parser) or paste raw resume text.
- 🎯 **Local Heuristic Evaluation Engine**:
  - Domain-specific skill library matching (Frontend, Backend, DevOps, Data Science, AI/ML, Cloud, etc.).
  - Contextual keyword overlap and TF-IDF style token similarity against job requirements.
  - Regex-based extraction for candidate names, emails, and degree/education credentials.
  - Chronological date & experience depth analysis.
  - Normalized **1–10 match score** with detailed strengths and gap analysis.
- 🛡️ **Duplicate Application Prevention**: Cryptographic MD5 requirement fingerprinting prevents duplicate applications for identical job postings.
- 📊 **Interactive Analytics Dashboard**: Embedded Chart.js visualizations tracking applicant volume, average match scores per role, and score distributions.
- 🗄️ **Persistent SQLite Storage**: Lightweight, zero-config relational database with automatic schema migrations.
- 🎨 **Modern Talent Workspace UI**: Clean, glassmorphic design system with responsive layouts, real-time feedback, and role-based candidate leaderboards.

---

## 🏗️ Architecture & Technology Stack

```mermaid
graph TD
    A[Client UI - Vanilla HTML5 / TailwindCSS / Chart.js] -->|Multipart PDF / JSON| B[Express.js Server]
    B --> C[PDF Text Extractor - pdf2json]
    B --> D[Local Evaluation & Heuristics Engine]
    D -->|Extracted Profile & Score| B
    B --> E[SQLite3 Database - resumes.db]
    B -->|Evaluation Results & Analytics| A
```

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | HTML5, Tailwind CSS, Chart.js, Vanilla JS | Interactive screening dashboard, candidate leaderboards, and visual analytics |
| **Backend** | Node.js, Express.js | REST API routing, file upload handling, and evaluation engine |
| **File Parsing** | `multer` (in-memory), `pdf2json` | Secure in-memory buffer processing and PDF text extraction |
| **Database** | SQLite3 (`resumes.db`) | Persistent candidate records, requirement hashes, and audit history |
| **Security & Privacy** | 100% Local Execution | No resume text or candidate data is sent to external cloud APIs or third parties |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** (v18.0.0 or higher recommended)
- **npm** (v9.0.0 or higher)

### Installation

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd smart-resume-screener
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure environment variables (Optional)**:
   Create or edit the `.env` file in the root directory:
   ```env
   PORT=3000
   ```

4. **Start the server**:
   ```bash
   node server.js
   ```

5. **Open the application**:
   Navigate to [http://localhost:3000](http://localhost:3000) in your web browser.

---

## 📖 Usage Guide

1. **Enter Role Context**:
   - Fill in **Company Name**, **Job Role / Title**, and the detailed **Job Description Requirements**.
2. **Upload Resumes**:
   - Choose one or more `.pdf` files or paste text into the **Raw Resume Text** field.
3. **Screen & Evaluate**:
   - Click **Screen Resumes**. The evaluation engine will extract candidate info, calculate fit metrics, and save the result.
4. **Filter & Review**:
   - View recent evaluation cards showing candidate skills, education, experience, score, and fit rationale.
   - Use the **Role Filter** dropdown to view candidate rankings for specific job openings.
5. **View Analytics**:
   - Click **View Analytics** in the top-right corner to inspect role-by-role applicant distributions and average scores.

---

## 🔌 API Reference

### 1. Screen Resumes
- **Endpoint**: `POST /api/screen`
- **Content-Type**: `multipart/form-data`
- **Body Parameters**:
  - `companyName` *(string, required)*: Name of the company.
  - `jobTitle` *(string, required)*: Job role/title.
  - `jobDescription` *(string, required)*: Detailed job description requirements.
  - `resumes` *(files, optional)*: Up to 25 PDF resume files.
  - `resumeText` *(string, optional)*: Raw pasted resume text.

### 2. List Evaluated Roles
- **Endpoint**: `GET /api/jobs`
- **Response**: Array of unique `{ company_name, job_title }` pairs.

### 3. Get Filtered Candidates
- **Endpoint**: `GET /api/candidates`
- **Query Parameters**:
  - `jobFilter` *(string, optional)*: Format `"CompanyName - JobTitle"` or `"ALL"`.
- **Response**: Array of candidate records sorted by `match_score DESC`.

### 4. Get Screening Analytics
- **Endpoint**: `GET /api/analytics`
- **Response**:
  - `applicantStats`: Applicant counts and average scores grouped by role.
  - `scoreDistribution`: Breakdown of match scores per role.

---

## 🗄️ Database Schema

The SQLite database (`resumes.db`) automatically initializes the `candidates` table:

```sql
CREATE TABLE IF NOT EXISTS candidates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_name TEXT NOT NULL,
  job_title TEXT NOT NULL,
  job_desc_hash TEXT,
  candidate_name TEXT,
  email TEXT,
  skills TEXT,
  experience TEXT,
  education TEXT,
  match_score INTEGER,
  justification TEXT,
  raw_resume_text TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 📂 Project Structure

```
smart-resume-screener/
├── public/
│   └── index.html          # Single-page dashboard UI (TailwindCSS + Chart.js)
├── .env                    # Environment configuration
├── .gitignore              # Git ignore rules
├── package.json            # Project metadata and dependencies
├── README.md               # Project documentation
├── resumes.db              # SQLite database (auto-generated)
└── server.js               # Express application, PDF parser & heuristic engine
```

---

## 🔒 Privacy & Local Processing

Unlike cloud-dependent screening solutions, **Smart Resume Screener** processes all PDF files, candidate names, contact details, and career histories entirely on your local machine. No data is shared with third-party AI APIs.

---

## 📄 License

This project is licensed under the [ISC License](LICENSE).
