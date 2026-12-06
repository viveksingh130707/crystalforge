import { useState, useContext } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import {
  Heading,
  useData,
  State,
  Context,
  MaterialCard,
  Exports,
  Reveal,
} from "../components/UI";
import { api, fmt } from "../services/api";
import { deletePrediction, loadUserData, removeSavedMaterial, updateSavedMaterial, savePrediction } from "../services/userData";
import { PredictionResult } from "./Predict";
import { requireSupabase } from "../services/supabase";

function DownloadSavedReport({ path, format, onError }: { path: string; format: string; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      const { data, error } = await requireSupabase().storage.from("reports").createSignedUrl(path, 60);
      if (error || !data?.signedUrl) throw error ?? new Error("Could not prepare this report download.");
      const link = document.createElement("a");
      link.href = data.signedUrl;
      link.download = `crystalforge-report.${format}`;
      link.rel = "noreferrer";
      link.click();
    } catch (e) { onError(e instanceof Error ? e.message : "Could not download this report."); }
    finally { setBusy(false); }
  }
  return <button className="ghost small" disabled={busy} onClick={() => void download()}><Download size={15} />{busy ? "Preparing…" : "Download saved file"}</button>;
}
export default function History() {
  const { data, error, loading, setData } = useData("/history");
  const [open, setOpen] = useState<any>(null),
    [busy, setBusy] = useState(false);
  const { notify, toggle } = useContext(Context);
  async function rerun(run: any) {
    setBusy(true);
    try {
      const result = await api("/predict", run.inputs);
      result.history_id = await savePrediction(run.inputs, result);
      const fresh = await loadUserData("/history");
      setData(fresh);
      setOpen(fresh.find((x: any) => x.id === result.history_id));
      notify("Run complete");
    } catch (e: any) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container">
      <Reveal>
        <Heading eyebrow="RESEARCH / HISTORY" title="Pick up where you left off.">
          Your predictions, inputs, and model versions stay with your account.
        </Heading>
      </Reveal>
      <State loading={loading} error={error} />
      {data?.length === 0 && (
        <div className="empty panel">
          <h3>No runs yet.</h3>
          <Link className="button" to="/predict">
            Make your first prediction
          </Link>
        </div>
      )}
      {data?.map((h: any) => (
        <article className="history-row panel" key={h.id}>
          <div>
            <span className="eyebrow">
            Prediction · {new Date(h.created).toLocaleString()}
            </span>
            <h3>
              {h.result.formula}
            </h3>
            <p>
              {fmt(h.result.predicted_voltage)} V · {h.result.model_version}
            </p>
          </div>
          <div className="actions">
            <button className="ghost small" onClick={() => setOpen(h)}>
              Open
            </button>
            <button
              className="ghost small"
              disabled={busy}
              onClick={() => rerun(h)}
            >
              Re-run
            </button>
            {h.result.id && (
              <button
                className="ghost small"
                onClick={() => toggle(h.result.id)}
              >
                Compare
              </button>
            )}
            <button
              className="ghost small danger"
              onClick={async () => {
                try {
                  await deletePrediction(h.id);
                  setData(data.filter((x: any) => x.id !== h.id));
                  if (open?.id === h.id) setOpen(null);
                } catch (e: any) {
                  notify(e.message);
                }
              }}
            >
              Delete
            </button>
          </div>
        </article>
      ))}
      {open && (
        <section className="history-open">
          <div className="results-heading">
          <h2>Prediction details</h2>
            <button className="ghost" onClick={() => setOpen(null)}>
              Close result
            </button>
          </div>
          <details className="panel">
            <summary>Saved input parameters</summary>
            <pre>{JSON.stringify(open.inputs, null, 2)}</pre>
          </details>
          <PredictionResult result={{ ...open.result, history_id: open.id }} />
        </section>
      )}
    </div>
  );
}
export function Saved() {
  const { data, error, loading, setData } = useData("/saved");
  const { notify } = useContext(Context);
  return (
    <div className="container">
      <Reveal>
        <Heading
          eyebrow="YOUR SHORTLIST"
          title="Promising materials. Kept close."
        >
          Save research notes alongside your candidates.
        </Heading>
      </Reveal>
      <State loading={loading} error={error} />
      {data?.length === 0 && (
        <div className="empty panel">
          <h3>No saved materials.</h3>
          <Link to="/discover" className="button">
            Explore candidates
          </Link>
        </div>
      )}
      {data?.map((s: any) => (
        <section key={s.material_id} className="saved-item">
          <MaterialCard m={s.material} />
          <form
            className="saved-note"
            onSubmit={async (e) => {
              e.preventDefault();
              const note = new FormData(e.currentTarget).get("note");
              try {
                await updateSavedMaterial(s.material_id, String(note ?? ""));
                notify("Note saved");
              } catch (e: any) {
                notify(e.message);
              }
            }}
          >
            <label>
              Research note
              <textarea
                name="note"
                maxLength={2000}
                defaultValue={s.note}
                placeholder="Why is this candidate interesting?"
              />
            </label>
            <div className="actions">
              <button className="ghost small">Save note</button>
              <button
                type="button"
                className="ghost small danger"
                onClick={async () => {
                  try {
                    await removeSavedMaterial(s.material_id);
                    setData(
                      data.filter((x: any) => x.material_id !== s.material_id),
                    );
                  } catch (e: any) {
                    notify(e.message);
                  }
                }}
              >
                Remove bookmark
              </button>
              <span className="muted">
                Saved {new Date(s.created).toLocaleDateString()}
              </span>
            </div>
          </form>
        </section>
      ))}
    </div>
  );
}
export function Reports() {
  const { data, error, loading } = useData("/reports");
  const { notify } = useContext(Context);
  return (
    <div className="container">
      <Reveal>
        <Heading
          eyebrow="EXPORT / REPORTS"
          title="Your research reports."
        >
          Reports you created are recorded here and can be generated again from your saved results.
        </Heading>
      </Reveal>
      <State loading={loading} error={error} />
      {data?.map((h: any) => (
          <article className="panel history-row" key={h.id}>
            <div>
              <span className="eyebrow">
                {h.report_format.toUpperCase()} REPORT · {new Date(h.created_at).toLocaleDateString()}
              </span>
              <h3>{h.result?.formula ?? h.material_id ?? "Saved prediction"}</h3>
              {h.result?.predicted_voltage != null && <p>{fmt(h.result.predicted_voltage)} V · {h.result.model_version}</p>}
            </div>
            <DownloadSavedReport path={h.storage_path} format={h.report_format} onError={notify} />
            <Exports id={h.material_id ?? undefined} history={h.prediction_id ?? undefined} />
          </article>
        ))}
      {data?.length === 0 && (
        <div className="empty panel">
          <h3>Your reports begin with a prediction.</h3>
          <Link className="button" to="/predict">
            Predict a material
          </Link>
        </div>
      )}
    </div>
  );
}
