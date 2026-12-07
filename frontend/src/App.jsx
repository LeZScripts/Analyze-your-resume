
import { useEffect, useRef, useState } from "react";
import AccountPanel from "./AccountPanel";
import { api, sessionInfo } from "./api";
import { changes, printReport } from "./ReportExport";
import {
  FileText,
  Briefcase,
  Search,
  LoaderCircle,
  Upload,
  CheckCircle2,
  Layers,
  Copy,
  ArrowRight,
  X,
} from "lucide-react";
import "./App.css";



function PdfPanel({ id, title, icon, file, busy, disabled, message, text, onSelect }) {
  return (
    <section className="panel">
      <div className="panel-heading">{icon}<h2>{title}</h2></div>
      <label className="file-control">
        <input id={id} type="file" accept=".pdf,application/pdf" disabled={disabled}
          aria-label={`Choose ${title} PDF`} onChange={event => {
            const selected = event.target.files?.[0];
            if (selected) onSelect(selected);
            event.target.value = "";
          }} />
        <span className="file-symbol">{busy ? <LoaderCircle className="spin" /> : text ? <CheckCircle2 /> : <Upload />}</span>
        <strong>{file?.name || `Choose ${title.toLowerCase()} PDF`}</strong>
        <small>{busy ? "Extracting text…" : file ? "Click to replace PDF" : "Browse files on your device"}</small>
      </label>
      <p className="file-note" role="status">{text ? `${message} · ${text.length.toLocaleString()} characters` : "Text-based PDF"}</p>
    </section>
  );
}

export default function App() {
  const [documents, setDocuments] = useState({});
  const [paste, setPaste] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [compare, setCompare] = useState(false);
  const [account, setAccount] = useState(sessionInfo);
  const [report, setReport] = useState(null);
  const [viewRevision, setViewRevision] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const dialogRef = useRef(null);
  const result = viewRevision && report?.revision ? report.revision : report;
  const delta = report?.revision ? changes(report) : null;
  const jd = paste ? pastedText.trim() : documents.jd?.text;
  const inputs = [documents.resume?.text, jd];
  if (compare) inputs.push(documents.revision?.text);
  const ready = inputs.filter(Boolean).length;
  const uploading = Object.values(documents).some(doc => doc.busy);

  function openReport(data) {
    setViewRevision(false);
    setReport(data);
    setCopyStatus("");
    setShowResults(true);
  }

  async function uploadPdf(file, key) {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a PDF file.");
      return;
    }
    setError("");
    setReport(null);
    setDocuments(prev => ({ ...prev, [key]: { file, busy: true } }));
    const body = new FormData();
    body.append("file", file);
    try {
      const {data} = await api.post("/upload-resume", body);
      if (!data.extracted_text?.trim()) throw new Error("No text could be extracted from this PDF.");
      setDocuments(prev => ({ ...prev, [key]: { file, text: data.extracted_text } }));
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
      setDocuments(prev => ({ ...prev, [key]: { file } }));
    }
  }

  function pdfPanel(key, title, icon) {
    const doc = documents[key] || {};
    return <PdfPanel id={key + "-file"} title={title} icon={icon} file={doc.file} busy={doc.busy}
      disabled={loading || doc.busy} text={doc.text} message="Ready" onSelect={file => uploadPdf(file, key)} />;
  }

  async function handleMatch(event) {
    event.preventDefault();
    if (ready !== inputs.length || uploading || loading) return;
    setLoading(true);
    setError("");
    try {
      const {data} = await api.post("/match-resume", {
        resume_text: documents.resume.text, resume_name: documents.resume.file.name,
        job_description: jd, job_name: paste ? "Pasted job description" : documents.jd.file.name,
        ...(compare && {revision_text: documents.revision.text, revision_name: documents.revision.file.name}),
      });
      openReport(data);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not analyze these documents.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!showResults) return;
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, [showResults]);

  // Copy a recommendation to the clipboard
  async function copySuggestion(item) {
    const text = [
      `Skill: ${item.skill}`,
      `Suggestion: ${item.suggestion}`,
      `Resume guidance: ${item.example}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(`Copied the ${item.skill} suggestion.`);
    } catch {
      setCopyStatus(
        "Could not copy the suggestion. Check your browser clipboard permissions."
      );
    }
  }

  const matched = result?.matched_skills || [];
  const missing = result?.missing_skills || [];
  const total = matched.length + missing.length;
  const score = Number(result?.match_score) || 0;

  return (
    <main className="page">
      <header className="masthead">
        <span className="brand-mark"><Layers size={23} /></span>
        Resume Matcher
      </header>
      <div className="content">
        <section className="intro">
          <div><h1>Analyze your resume</h1>
          <p>Compare your resume with a job description to see where your skills match and what to highlight.</p></div>
          <div className="document-art" aria-hidden="true"><FileText /><Briefcase /></div>
        </section>
        <fieldset disabled={loading || uploading} className="account-controls"><AccountPanel account={account} latestId={report?.id} onOpen={openReport}
          onAccount={value => { setAccount(value); setReport(null); setShowResults(false); setDocuments({}); setPastedText(""); }}
          onDelete={id => { if (report?.id === id) setReport(null); }} /></fieldset>
        <form className="workspace" onSubmit={handleMatch}>
          <div className="options">
            <label>Job description source <select disabled={loading || uploading} value={paste ? "paste" : "pdf"}
              onChange={e => { setPaste(e.target.value === "paste"); setReport(null); }}>
              <option value="pdf">Upload PDF</option><option value="paste">Paste text</option>
            </select></label>
            <label><input type="checkbox" checked={compare} disabled={loading || uploading}
              onChange={e => { setCompare(e.target.checked); setReport(null); }} /> Compare two resume versions</label>
          </div>
          {pdfPanel("resume", compare ? "Original resume" : "Your resume", <FileText />)}
          {paste ? <section className="panel"><label htmlFor="jd-paste"><h2>Job description</h2></label>
            <textarea id="jd-paste" disabled={loading} value={pastedText} placeholder="Paste the job requirements here"
              onChange={e => { setPastedText(e.target.value); setReport(null); }} /></section> : pdfPanel("jd", "Job description", <Briefcase />)}
          {compare && pdfPanel("revision", "Revised resume", <FileText />)}
          <div className="action-bar">
            <span>{ready} of {inputs.length} inputs ready</span>
            <button className="primary" disabled={loading || uploading || ready !== inputs.length}>
              {loading ? <><LoaderCircle className="spin" /> Analyzing documents…</> : <>Analyze resume match <ArrowRight /></>}
            </button>
          </div>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {result && !showResults && <button className="secondary reopen" onClick={() => setShowResults(true)}><Search /> View matching results</button>}
      </div>
      {result && showResults && (
        <dialog ref={dialogRef} className="report" aria-labelledby="report-title"
          onCancel={() => setShowResults(false)}
          onClick={event => { if (event.target === event.currentTarget) setShowResults(false); }}>
          <div className="report-inner">
            <header className="report-heading">
              <div><span className="status"><CheckCircle2 /> Analysis complete</span>
                <h2 id="report-title">Your matching results</h2></div>
              <button className="close" autoFocus aria-label="Close matching results" onClick={() => setShowResults(false)}><X /></button>
            </header>
            <p className="report-source">{report.job_name} · {result.resume_name}</p>
            {delta && <section className="comparison"><h3>Version comparison</h3>
              <p>Similarity change <strong>{delta.score} percentage points</strong></p>
              <p>Gained skills · {delta.gained}</p><p>Lost skills · {delta.lost}</p>
              <div className="version-buttons">{["Original", "Revised"].map((name, index) =>
                <button key={name} className="secondary" aria-pressed={viewRevision === Boolean(index)}
                  onClick={() => { setViewRevision(Boolean(index)); setCopyStatus(""); }}>{name}</button>)}</div>
            </section>}
            <div className="metrics">
              <section className="metric similarity"><h3>Text similarity</h3>
                <strong>{score.toFixed(2)}<small>%</small></strong>
                <div className="meter" aria-hidden="true"><i style={{width: Math.min(100, Math.max(0, score)) + "%"}} /></div>
                <p>Wording overlap across both documents</p>
              </section>
              <section className="metric coverage"><h3>Skill coverage</h3>
                <strong>{matched.length}<small> / {total}</small></strong>
                <div className="meter" aria-hidden="true"><i style={{width: (total ? 100 * matched.length / total : 0) + "%"}} /></div>
                <p>{total ? "Detected job skills found in your resume" : "No supported skills detected in this job description"}</p>
              </section>
            </div>
            <div className="skill-grid">
              <section><h3>Matched skills</h3>{matched.length ? <div className="evidence-list">{matched.map(skill => <details key={skill}><summary>{skill}</summary>
                <blockquote>{result.evidence?.[skill] || "No excerpt available."}</blockquote></details>)}</div> : <p>No matched skills detected.</p>}</section>
              <section><h3>Missing skills</h3>{missing.length ? <ul className="missing">{missing.map(skill => <li key={skill}>{skill}</li>)}</ul> : <p>{total ? "All detected job skills appear in your resume." : "No supported job skills to compare."}</p>}</section>
            </div>
            {result.recommendations?.length > 0 && <section className="suggestions">
              <h3>Resume recommendations</h3>
              <p>Start with skills you can demonstrate through a project or experience.</p>
              {result.recommendations.map(item => <details key={item.skill}>
                <summary>{item.skill}<span>{item.section}</span></summary>
                <div className="guidance"><p>{item.suggestion}</p><p>{item.example}</p>
                  <button className="secondary" onClick={() => copySuggestion(item)}><Copy /> Copy suggestion</button></div>
              </details>)}

            </section>}
            <footer><CheckCircle2 /> Analysis saved · Record #{report.id}
              <button className="secondary" onClick={() => { if (!printReport(report)) setCopyStatus("Allow pop-ups to print the report."); }}>Print / save PDF</button></footer>
            <p role="status">{copyStatus}</p>
          </div>
        </dialog>
      )}
    </main>
  );
}
