// Build a separate printable document so pagination is independent of the scrolling dialog.
export function printReport(report) {
  const win = window.open("", "_blank");
  if (!win) return false;
  win.opener = null;
  const doc = win.document;
  doc.title = "Resume match report " + report.id;
  const style = doc.createElement("style");
  style.textContent = "@page{margin:18mm}body{font:11pt/1.5 system-ui;color:#193f39;max-width:780px;margin:auto}h1,h2,h3{break-after:avoid}p,li{overflow-wrap:anywhere}section+section{break-before:page}h2{border-bottom:1px solid #abc}li{margin-bottom:6px}";
  doc.head.append(style);
  function add(parent, tag, text) {
    const el = doc.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  add(doc.body, "h1", "Resume matching report");
  add(doc.body, "p", report.job_name + " · Analysis #" + report.id);
  if (report.revision) {
    const delta = changes(report);
    add(doc.body, "p", "Similarity change: " + delta.score + " percentage points. Gained skills: " + delta.gained + ". Lost skills: " + delta.lost + ".");
  }
  for (const version of [report, report.revision].filter(Boolean)) {
    const section = add(doc.body, "section", "");
    add(section, "h2", version.resume_name);
    add(section, "p", "Text similarity: " + version.match_score.toFixed(2) + "%");
    add(section, "p", "Skill coverage: " + version.matched_skills.length + " / " + (version.matched_skills.length + version.missing_skills.length));
    add(section, "h3", "Matched skills");
    add(section, "p", version.matched_skills.join(", ") || "None detected");
    for (const [skill, snippet] of Object.entries(version.evidence || {})) add(section, "p", skill + " — " + snippet);
    add(section, "h3", "Missing skills");
    add(section, "p", version.missing_skills.join(", ") || "None detected");
    if (version.recommendations.length) add(section, "h3", "Recommendations");
    for (const item of version.recommendations) add(section, "p", item.skill + " — " + item.suggestion + " " + item.example);
  }
  win.focus();
  win.print();
  return true;
}

export function changes(report) {
  const first = report.matched_skills;
  const next = report.revision.matched_skills;
  const diff = report.revision.match_score - report.match_score;
  return {
    score: (diff > 0 ? "+" : "") + diff.toFixed(2),
    gained: next.filter(skill => !first.includes(skill)).join(", ") || "None",
    lost: first.filter(skill => !next.includes(skill)).join(", ") || "None",
  };
}
