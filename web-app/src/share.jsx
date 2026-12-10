import { useState } from 'react';
import { Share2, MessageCircle, Link2, Check } from 'lucide-react';
import { money, campusDistance, travelEstimates, formatMinutes } from './utils';

/** The message a student sends when sharing a home, e.g. in a WhatsApp group. */
export function shareText(home, url) {
  const prices = (home.rooms || []).map(r => Number(r.price_per_month)).filter(Number.isFinite);
  const travel = travelEstimates(campusDistance(home));
  const details = [
    prices.length ? `from ${money(Math.min(...prices))}/month` : null,
    home.school_name ? `near ${home.school_name}` : null,
    travel ? `~${formatMinutes(travel.walkMinutes)} walk` : null,
  ].filter(Boolean).join(', ');
  return `${home.title}${details ? `: ${details}` : ''}.${home.is_verified ? ' Verified by StudentHomeZ.' : ''}\n${url}`;
}

/**
 * Share a home: the phone's own share sheet where available (WhatsApp, SMS…),
 * otherwise WhatsApp and Copy link.
 */
export function ShareHome({ home }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/homes/${home.id}`;
  const text = shareText(home, url);

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: home.title, text: text.replace(`\n${url}`, ''), url }); return; }
      catch (err) { if (err?.name === 'AbortError') return; }
    }
    setOpen(o => !o);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); }
  }

  return <div className="share-home">
    <button className="button secondary small" onClick={share} aria-expanded={open}><Share2 size={16} />Share</button>
    {open && <div className="share-menu" role="menu">
      <a role="menuitem" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}><MessageCircle size={16} />WhatsApp</a>
      <button role="menuitem" type="button" onClick={copy}>{copied ? <Check size={16} /> : <Link2 size={16} />}{copied ? 'Link copied' : 'Copy link'}</button>
    </div>}
  </div>;
}
