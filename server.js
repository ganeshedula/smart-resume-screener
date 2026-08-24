require('dotenv').config();
const express = require('express');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const crypto = require('crypto');
const PDFParser = require('pdf2json');

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Reliable PDF text extraction using pdf2json
function extractTextFromPDF(buffer) {
  return new Promise((resolve, reject) => {
    const pdfParser = new PDFParser(null, 1);

    pdfParser.on('pdfParser_dataError', (errData) => {
      reject(errData.parserError);
    });

    pdfParser.on('pdfParser_dataReady', () => {
      const rawText = pdfParser.getRawTextContent();
      resolve(rawText);
    });

    pdfParser.parseBuffer(buffer);
  });
}

// 1. Initialize SQLite Database with requirement fingerprint support
const db = new sqlite3.Database('./resumes.db', (err) => {
  if (err) console.error('Database connection error:', err);
  else console.log('Connected to SQLite database.');
});

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS candidates (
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
  )`);

  // Auto-migration for existing databases
  db.run(`ALTER TABLE candidates ADD COLUMN company_name TEXT DEFAULT 'Default Company'`, () => {});
  db.run(`ALTER TABLE candidates ADD COLUMN job_title TEXT DEFAULT 'General Position'`, () => {});
  db.run(`ALTER TABLE candidates ADD COLUMN job_desc_hash TEXT DEFAULT ''`, () => {});
});

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'for', 'from', 'have', 'in', 'is',
  'it', 'of', 'on', 'or', 'our', 'that', 'the', 'their', 'this', 'to', 'we', 'will', 'with',
  'you', 'your', 'who', 'must', 'should', 'looking', 'need', 'needs', 'required', 'preferred',
  'role', 'job', 'candidate', 'team', 'work', 'working', 'experience', 'strong', 'good'
]);

const SKILL_LIBRARY = [
  'javascript', 'typescript', 'node.js', 'express', 'react', 'next.js', 'vue', 'angular',
  'html', 'css', 'tailwind', 'bootstrap', 'python', 'java', 'c++', 'c#', 'golang', 'php',
  'ruby', 'sql', 'mysql', 'postgresql', 'sqlite', 'mongodb', 'redis', 'graphql', 'rest api',
  'docker', 'kubernetes', 'aws', 'azure', 'gcp', 'firebase', 'linux', 'git', 'github',
  'jenkins', 'terraform', 'ansible', 'pandas', 'numpy', 'scikit-learn', 'tensorflow', 'pytorch',
  'machine learning', 'deep learning', 'nlp', 'data analysis', 'data visualization', 'power bi',
  'tableau', 'excel', 'figma', 'ui/ux', 'testing', 'jest', 'cypress', 'playwright',
  'microservices', 'system design', 'agile', 'scrum', 'communication', 'leadership',
  'problem solving', 'api', 'full stack', 'backend', 'frontend'
];

const DEGREE_PATTERNS = [
  /b\.?\s?tech\b/i, /m\.?\s?tech\b/i, /bachelor(?:'s)?/i, /master(?:'s)?/i, /b\.?\s?e\b/i,
  /m\.?\s?e\b/i, /bca\b/i, /mca\b/i, /bsc\b/i, /msc\b/i, /mba\b/i, /phd\b/i, /doctorate/i
];

function normalizeText(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeToken(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#./\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractEmail(text) {
  const match = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : 'N/A';
}

function extractCandidateName(text, email) {
  const lines = normalizeText(text)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines.slice(0, 8)) {
    if (line.length > 2 && line.length < 50 && !/@|http|www\.|\d{5,}/i.test(line)) {
      const cleaned = line.replace(/[^A-Za-z\s.-]/g, ' ').replace(/\s+/g, ' ').trim();
      const words = cleaned.split(' ').filter(Boolean);
      if (words.length >= 2 && words.length <= 4 && words.every((word) => /^[A-Z][a-zA-Z.-]+$/.test(word))) {
        return cleaned;
      }
    }
  }

  if (email !== 'N/A') {
    const localPart = email.split('@')[0].replace(/[._-]+/g, ' ').trim();
    if (localPart) {
      return localPart.replace(/\b\w/g, (char) => char.toUpperCase());
    }
  }

  return 'N/A';
}

function extractSkills(text) {
  const normalized = normalizeToken(text);
  const foundSkills = SKILL_LIBRARY.filter((skill) => normalized.includes(normalizeToken(skill)));
  return [...new Set(foundSkills)].slice(0, 12).map((skill) =>
    skill.replace(/\b\w/g, (char) => char.toUpperCase())
  );
}

function extractEducation(text) {
  const lines = normalizeText(text).split('\n').map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    if (DEGREE_PATTERNS.some((pattern) => pattern.test(line))) {
      return line.slice(0, 140);
    }
  }
  return 'Not clearly specified';
}

function extractExperienceYears(text) {
  const normalized = normalizeText(text);
  const explicitMatch = normalized.match(/(\d{1,2})\+?\s*(?:years|yrs)(?:\s+of)?\s+experience/i);
  if (explicitMatch) {
    return Number(explicitMatch[1]);
  }

  const currentYear = new Date().getFullYear();
  const years = [...normalized.matchAll(/\b(19\d{2}|20\d{2})\b/g)]
    .map((match) => Number(match[1]))
    .filter((year) => year >= 1995 && year <= currentYear);

  if (years.length >= 2) {
    const minYear = Math.min(...years);
    const maxYear = Math.max(...years);
    return Math.max(0, Math.min(currentYear - minYear, maxYear - minYear + 1));
  }

  return 0;
}

function extractExperienceSummary(text, years) {
  const normalized = normalizeText(text);
  const lines = normalized.split('\n').map((line) => line.trim()).filter(Boolean);

  const roleLine = lines.find((line) =>
    /(engineer|developer|analyst|manager|designer|intern|consultant|specialist|architect)/i.test(line)
  );

  if (years > 0 && roleLine) {
    return `${years}+ years inferred experience, recent role: ${roleLine.slice(0, 90)}`;
  }

  if (years > 0) {
    return `${years}+ years inferred professional experience`;
  }

  if (roleLine) {
    return `Role evidence found: ${roleLine.slice(0, 90)}`;
  }

  return 'Experience level not clearly specified';
}

function extractKeywords(text) {
  return [...new Set(
    normalizeToken(text)
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
  )];
}

function computeKeywordOverlap(jobKeywords, resumeKeywords) {
  const resumeSet = new Set(resumeKeywords);
  return jobKeywords.filter((keyword) => resumeSet.has(keyword));
}

function evaluateResumeLocally(resumeText, companyName, jobTitle, jobDescription) {
  const normalizedResume = normalizeText(resumeText);
  const normalizedJob = normalizeText(`${jobTitle}\n${jobDescription}`);

  const email = extractEmail(normalizedResume);
  const candidateName = extractCandidateName(normalizedResume, email);
  const skills = extractSkills(normalizedResume);
  const education = extractEducation(normalizedResume);
  const years = extractExperienceYears(normalizedResume);
  const experience = extractExperienceSummary(normalizedResume, years);

  const resumeKeywords = extractKeywords(normalizedResume);
  const jobKeywords = extractKeywords(normalizedJob);
  const matchedKeywords = computeKeywordOverlap(jobKeywords, resumeKeywords);

  const jobSkills = extractSkills(normalizedJob).map((skill) => skill.toLowerCase());
  const resumeSkills = extractSkills(normalizedResume).map((skill) => skill.toLowerCase());
  const matchedSkills = jobSkills.filter((skill) => resumeSkills.includes(skill));
  const missingSkills = jobSkills.filter((skill) => !resumeSkills.includes(skill));

  let score = 3;
  score += Math.min(4, matchedSkills.length * 1.1);
  score += Math.min(2, matchedKeywords.length / 6);
  if (years >= 5) score += 1.2;
  else if (years >= 2) score += 0.8;
  else if (years >= 1) score += 0.4;
  if (education !== 'Not clearly specified') score += 0.5;
  if (normalizeToken(normalizedResume).includes(normalizeToken(jobTitle))) score += 0.8;

  score = Math.max(1, Math.min(10, Math.round(score)));

  const strengths = [];
  if (matchedSkills.length) {
    strengths.push(`matched skills include ${matchedSkills.slice(0, 5).join(', ')}`);
  }
  if (years > 0) {
    strengths.push(`${years}+ years of inferred experience`);
  }
  if (education !== 'Not clearly specified') {
    strengths.push(`education evidence found`);
  }

  const risks = [];
  if (missingSkills.length) {
    risks.push(`missing or unclear requirements such as ${missingSkills.slice(0, 4).join(', ')}`);
  }
  if (!years) {
    risks.push('experience depth is not clearly stated');
  }
  if (matchedKeywords.length < 4) {
    risks.push('limited overlap with the role description keywords');
  }

  const justificationParts = [
    `${candidateName} was evaluated locally for ${jobTitle} at ${companyName}.`,
    strengths.length ? `Strengths: ${strengths.join('; ')}.` : 'Strengths were limited in the extracted resume text.',
    risks.length ? `Gaps: ${risks.join('; ')}.` : 'No major gaps were detected from the available text.',
    `Final score: ${score}/10 based on skill overlap, keyword match, education evidence, and inferred experience.`
  ];

  return {
    candidate_name: candidateName,
    email,
    skills,
    experience,
    education,
    match_score: score,
    justification: justificationParts.join(' ')
  };
}

// 3. API: Batch Upload & Screen Resumes
app.post('/api/screen', upload.array('resumes', 25), async (req, res) => {
  try {
    const companyName = (req.body.companyName || 'General Company').trim();
    const jobTitle = (req.body.jobTitle || 'General Position').trim();
    const jobDescription = (req.body.jobDescription || '').trim();
    const rawResumeText = req.body.resumeText ? req.body.resumeText.trim() : '';

    if (!jobDescription || !jobTitle || !companyName) {
      return res.status(400).json({ error: 'Company name, job title, and job description requirements are required.' });
    }

    // Generate a hash of normalized job description requirements
    const normalizedDesc = jobDescription.toLowerCase().replace(/\s+/g, ' ').trim();
    const descHash = crypto.createHash('md5').update(normalizedDesc).digest('hex');

    const itemsToProcess = [];

    // Collect all uploaded PDF file buffers
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        try {
          const text = await extractTextFromPDF(file.buffer);
          itemsToProcess.push({ fileName: file.originalname, text });
        } catch (pdfErr) {
          itemsToProcess.push({ fileName: file.originalname, error: 'Failed to extract PDF text' });
        }
      }
    }

    // Collect raw pasted text
    if (rawResumeText) {
      itemsToProcess.push({ fileName: 'Pasted Text Resume', text: rawResumeText });
    }

    if (itemsToProcess.length === 0) {
      return res.status(400).json({ error: 'Please upload at least one PDF resume or paste resume text.' });
    }

    const results = [];

    // Process each resume
    for (const item of itemsToProcess) {
      if (item.error) {
        results.push({ fileName: item.fileName, status: 'error', error: item.error });
        continue;
      }

      try {
        const analysis = evaluateResumeLocally(item.text, companyName, jobTitle, jobDescription);

        // Strict Check: Same Company + Same Job Title + Exact Same Requirements Hash + Same Candidate
        const existing = await new Promise((resolve, reject) => {
          const checkQuery = `
            SELECT id, candidate_name, email FROM candidates 
            WHERE LOWER(TRIM(company_name)) = LOWER(?)
              AND LOWER(TRIM(job_title)) = LOWER(?) 
              AND job_desc_hash = ?
              AND (
                (email = ? AND email != 'N/A' AND email != '') 
                OR (candidate_name = ? AND candidate_name != 'N/A' AND candidate_name != '')
              )
          `;
          db.get(checkQuery, [companyName, jobTitle, descHash, analysis.email, analysis.candidate_name], (err, row) => {
            if (err) reject(err);
            else resolve(row);
          });
        });

        if (existing) {
          results.push({
            fileName: item.fileName,
            status: 'skipped',
            error: `Candidate "${analysis.candidate_name}" (${analysis.email}) has already applied for "${jobTitle}" at "${companyName}" with these exact requirements.`,
            candidate_name: analysis.candidate_name,
            company_name: companyName,
            job_title: jobTitle,
          });
          continue;
        }

        // Save candidate record with requirements hash
        const insertId = await new Promise((resolve, reject) => {
          const stmt = db.prepare(`
            INSERT INTO candidates (company_name, job_title, job_desc_hash, candidate_name, email, skills, experience, education, match_score, justification, raw_resume_text)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);

          stmt.run(
            companyName,
            jobTitle,
            descHash,
            analysis.candidate_name,
            analysis.email,
            JSON.stringify(analysis.skills),
            analysis.experience,
            analysis.education,
            analysis.match_score,
            analysis.justification,
            item.text,
            function (insertErr) {
              if (insertErr) reject(insertErr);
              else resolve(this.lastID);
            }
          );
        });

        results.push({
          id: insertId,
          fileName: item.fileName,
          status: 'success',
          company_name: companyName,
          job_title: jobTitle,
          ...analysis,
        });
      } catch (procErr) {
        results.push({
          fileName: item.fileName,
          status: 'error',
          error: procErr.message || 'Evaluation failed',
        });
      }
    }

    res.json({ processedCount: results.length, results });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error while processing batch: ' + error.message });
  }
});

// 4. API: Get Unique Companies and Job Titles
app.get('/api/jobs', (req, res) => {
  db.all(
    'SELECT DISTINCT company_name, job_title FROM candidates WHERE company_name IS NOT NULL AND job_title IS NOT NULL ORDER BY company_name ASC, job_title ASC',
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    }
  );
});

// 5. API: Get Filtered Candidates
app.get('/api/candidates', (req, res) => {
  const filter = req.query.jobFilter;
  let query = 'SELECT * FROM candidates ';
  const params = [];

  if (filter && filter !== 'ALL' && filter !== 'undefined') {
    const separatorIdx = filter.indexOf(' - ');
    if (separatorIdx !== -1) {
      const company = filter.substring(0, separatorIdx).trim();
      const role = filter.substring(separatorIdx + 3).trim();
      query += 'WHERE LOWER(TRIM(company_name)) = LOWER(?) AND LOWER(TRIM(job_title)) = LOWER(?) ';
      params.push(company, role);
    }
  }

  query += 'ORDER BY match_score DESC, created_at DESC';

  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    const formattedRows = rows.map((row) => ({
      ...row,
      skills: JSON.parse(row.skills || '[]'),
    }));
    res.json(formattedRows);
  });
});

// 6. API: Aggregated Analytics for Visual Charts
app.get('/api/analytics', (req, res) => {
  const applicantsQuery = `
    SELECT (company_name || ' - ' || job_title) as role_label, COUNT(*) as applicant_count, AVG(match_score) as avg_score
    FROM candidates
    GROUP BY company_name, job_title
  `;

  const scoresQuery = `
    SELECT (company_name || ' - ' || job_title) as role_label, match_score, COUNT(*) as score_count
    FROM candidates
    GROUP BY company_name, job_title, match_score
    ORDER BY match_score ASC
  `;

  db.all(applicantsQuery, [], (err, applicantStats) => {
    if (err) return res.status(500).json({ error: err.message });

    db.all(scoresQuery, [], (err2, scoreDistribution) => {
      if (err2) return res.status(500).json({ error: err2.message });

      res.json({
        applicantStats,
        scoreDistribution,
      });
    });
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
