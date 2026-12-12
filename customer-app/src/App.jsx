import { useState } from "react";
import Wizard from "./Wizard.jsx";
import { TrackLookup, ClaimView } from "./Track.jsx";

export default function App() {
  const [view, setView] = useState("home"); // home | file | track | claim
  const [claimId, setClaimId] = useState(null);
  const [justFiled, setJustFiled] = useState(false);
  const [failedFiles, setFailedFiles] = useState([]);

  const openClaim = (id) => {
    setClaimId(id);
    setJustFiled(false);
    setFailedFiles([]);
    setView("claim");
  };

  const handleFiled = (id, failed) => {
    setClaimId(id);
    setJustFiled(true);
    setFailedFiles(failed);
    setView("claim");
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            className="brand btn-ghost"
            onClick={() => setView("home")}
            title="Back to start"
          >
            Claim<span>Desk</span>
          </button>
        </div>
      </header>

      <main className="container">
        {view === "home" && <Home onStart={() => setView("file")} onTrack={() => setView("track")} />}
        {view === "file" && <Wizard onFiled={handleFiled} onBack={() => setView("home")} />}
        {view === "track" && <TrackLookup onBack={() => setView("home")} onOpen={openClaim} />}
        {view === "claim" && claimId && (
          <ClaimView
            claimId={claimId}
            justFiled={justFiled}
            failedFiles={failedFiles}
            onRetryDone={() => setFailedFiles([])}
            onBack={() => setView("home")}
          />
        )}
      </main>

      <footer className="footer">
        ClaimDesk · ACKO Buildathon demo · synthetic data, not a real insurer
      </footer>
    </div>
  );
}

function Home({ onStart, onTrack }) {
  return (
    <>
      <section className="hero">
        <h1>Bad day? Let's get the car fixed.</h1>
        <p>
          File a claim in about three minutes, or check where an existing one
          stands. No long forms, no jargon — we'll do the heavy lifting.
        </p>
      </section>
      <div className="stack">
        <button className="btn btn-primary" onClick={onStart}>
          Start a claim
        </button>
        <button className="btn btn-secondary" onClick={onTrack}>
          Track a claim
        </button>
      </div>
      <p className="muted small center">
        Keep your policy number and car registration handy.
      </p>
    </>
  );
}
