import { useEffect, useState } from 'react';
import { Check, RotateCcw, Undo2, X } from 'lucide-react';
import type { MediaItem } from '../types';

interface Marker {
  xPct: number;
  yPct: number;
}

export function PhotoCounterModal({
  item,
  imageUrl,
  onClose,
  onSaveCount
}: {
  item: MediaItem;
  imageUrl: string;
  onClose: () => void;
  onSaveCount: (count: number, label: string, markersJson: string) => Promise<void>;
}) {
  const [markers, setMarkers] = useState<Marker[]>(() => {
    try {
      const parsed = JSON.parse(item.markers_json || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [label, setLabel] = useState(item.count_label || 'birds');
  const [brightness, setBrightness] = useState<number | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 64, 64);
        const data = ctx.getImageData(0, 0, 64, 64).data;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
        }
        setBrightness(Math.round((sum / (64 * 64) / 255) * 100));
      } catch {
        // ignore
      }
    };
    img.src = imageUrl;
  }, [imageUrl]);

  function handleTapImage(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(2));
    const yPct = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(2));
    setMarkers((prev) => [...prev, { xPct, yPct }]);
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="card-header">
          <div>
            <div style={{ fontWeight: 800 }}>Tap-to-Count Photo Inspector</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              Tap each bird/egg/tray in photo to mark &amp; count • {brightness !== null ? `Light: ${brightness}%` : ''}
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div
          onClick={handleTapImage}
          style={{
            position: 'relative',
            width: '100%',
            borderRadius: 10,
            overflow: 'hidden',
            cursor: 'crosshair',
            userSelect: 'none',
            border: '2px solid var(--primary)'
          }}
        >
          <img src={imageUrl} alt={item.caption} style={{ width: '100%', maxHeight: '55dvh', objectFit: 'contain', display: 'block', background: '#111' }} />
          {markers.map((m, idx) => (
            <span
              key={idx}
              style={{
                position: 'absolute',
                left: `${m.xPct}%`,
                top: `${m.yPct}%`,
                transform: 'translate(-50%, -50%)',
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: '#16a34a',
                color: '#fff',
                border: '2px solid #fff',
                fontSize: '0.68rem',
                fontWeight: 800,
                display: 'grid',
                placeItems: 'center',
                boxShadow: '0 2px 6px rgba(0,0,0,0.4)'
              }}
            >
              {idx + 1}
            </span>
          ))}
        </div>

        <div className="form-grid" style={{ marginTop: 10 }}>
          <div className="field">
            <label>Counted Type / गिनती किसकी</label>
            <select value={label} onChange={(e) => setLabel(e.target.value)}>
              <option value="birds">Birds / मुर्गियाँ</option>
              <option value="eggs">Eggs / अंडे</option>
              <option value="chicks">Chicks / चूज़े</option>
              <option value="trays">Hydroponic Trays / ट्रे</option>
            </select>
          </div>
          <div className="field">
            <label>Verified Count / कुल गिनती</label>
            <input value={markers.length} readOnly style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--primary)' }} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setMarkers((prev) => prev.slice(0, -1))}
            disabled={markers.length === 0}
          >
            <Undo2 size={14} /> Undo
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setMarkers([])}
            disabled={markers.length === 0}
          >
            <RotateCcw size={14} /> Reset
          </button>
          <button
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => onSaveCount(markers.length, label, JSON.stringify(markers))}
          >
            <Check size={16} /> Save Count ({markers.length} {label})
          </button>
        </div>
      </div>
    </div>
  );
}
