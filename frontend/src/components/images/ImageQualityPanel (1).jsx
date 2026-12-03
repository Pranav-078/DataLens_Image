import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileArchive, Image as ImageIcon, LoaderCircle, UploadCloud } from "lucide-react";
import { analyzeImageArchive } from "../../services/imageAnalysis";
import { getApiError } from "../../services/api";

/** Optional image-quality panel; render alongside the existing CSV upload panel. */
export function ImageQualityPanel({ onAnalyzed }) {
  const [archive, setArchive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const summary = useMemo(() => result ? [
    ["Images", result.image_count], ["Valid", result.valid_image_count],
    ["Corrupted", result.corrupted_image_count], ["Issues", result.issue_count]
  ] : [], [result]);

  async function run() {
    if (!archive) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await analyzeImageArchive(archive);
      setResult(response.data);
      onAnalyzed?.(response.data);
    } catch (e) { setError(getApiError(e)); }
    finally { setBusy(false); }
  }

  return <section className="panel image-quality-panel">
    <div className="panel-heading">
      <div><h3><ImageIcon size={18} /> Image quality analysis</h3>
      <p>Optionally inspect a ZIP archive of dataset images.</p></div>
      <span className="subtle-chip">OPTIONAL</span>
    </div>
    <label className="image-archive-drop">
      <FileArchive size={22} />
      <strong>{archive ? archive.name : "Choose an image ZIP archive"}</strong>
      <span>JPG, PNG, WEBP, TIFF and BMP inside ZIP · 50 MB archive limit</span>
      <input type="file" accept=".zip,application/zip" hidden onChange={e => {
        const file = e.target.files?.[0] || null;
        setResult(null); setError("");
        if (file && !file.name.toLowerCase().endsWith(".zip")) {
          setArchive(null); setError("Choose a .zip archive."); return;
        }
        if (file && file.size > 50 * 1024 * 1024) {
          setArchive(null); setError("Image ZIP archives must be 50 MB or smaller."); return;
        }
        setArchive(file);
      }} />
    </label>
    <button className="primary-button" disabled={!archive || busy} onClick={run}>
      {busy ? <><LoaderCircle size={16} className="spin" /> Analyzing images…</> : <><UploadCloud size={16}/> Analyze images</>}
    </button>
    {error && <div className="inline-alert"><AlertTriangle size={16}/>{error}</div>}
    {result && <>
      <div className="image-quality-stats">{summary.map(([label, value]) =>
        <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      <div className="image-issue-list">
        {result.issues.slice(0, 30).map((issue, index) => <div className="image-issue" key={`${issue.file}-${issue.type}-${index}`}>
          <AlertTriangle size={15}/><div><strong>{issue.type.replaceAll("_", " ")}</strong>
          <span>{issue.file} — {issue.message}</span></div><small>{issue.severity}</small>
        </div>)}
        {!result.issues.length && <p className="image-clean"><CheckCircle2 size={16}/> No image quality issues detected.</p>}
      </div>
      <p className="muted-note">{result.visually_similar_pairs.length} visually similar pair(s). {result.notes?.[0]}</p>
    </>}
  </section>;
}
