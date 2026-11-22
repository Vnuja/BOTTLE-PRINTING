import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';

const ICON = { purchase: '🧾', order: '📦', batch: '🧪', supplier: '🏭' };

export default function GlobalSearch() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const input = useRef(null);
  const box = useRef(null);
  const nav = useNavigate();

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      return undefined;
    }
    let live = true;
    const t = setTimeout(() => {
      api('/search', { params: { q: term } })
        .then((r) => live && setResults(r.data))
        .catch(() => live && setResults([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const onClick = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, []);

  const go = (to) => {
    setOpen(false);
    setQ('');
    nav(to);
  };

  return (
    <div className="gsearch" ref={box}>
      <input
        ref={input}
        value={q}
        placeholder="Search POs, orders, batches, suppliers…  (Ctrl+K)"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
      />
      {open && q.trim().length >= 2 && (
        <div className="gsearch-menu">
          {results.length === 0 && <div className="gsearch-empty muted">No matches</div>}
          {results.map((r) => (
            <button key={`${r.type}-${r.id}`} className="gsearch-item" onClick={() => go(r.to)}>
              <span>{ICON[r.type]}</span>
              <span>
                <strong>{r.title}</strong>
                <small className="muted">{r.subtitle}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
