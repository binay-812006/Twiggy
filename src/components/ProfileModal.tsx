import React, { useState } from 'react';
import { X, ShieldCheck, KeyRound, Copy, Check, LogOut } from 'lucide-react';
import { apiFetch } from '../api';
import type { Diet, UserProfile } from '../types';

interface ProfileModalProps {
  profile: UserProfile;
  onSave: (updated: Partial<UserProfile>) => Promise<void>;
  onClose: () => void;
  onSignOut: () => void;
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut'];
const DIETS: { value: Diet; label: string; desc: string }[] = [
  { value: 'veg', label: 'Vegetarian', desc: 'Plant & dairy only' },
  { value: 'jain', label: 'Jain', desc: 'Strict Jain-friendly dishes' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg + eggs' },
  { value: 'nonveg', label: 'Non-veg', desc: 'All dishes allowed' },
];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  onSave,
  onClose,
  onSignOut,
}) => {
  const [city, setCity] = useState(profile.city || 'Bengaluru');
  const [address, setAddress] = useState(profile.address || '');
  const [diet, setDiet] = useState<Diet>(profile.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(profile.allergens || []);
  const [budget, setBudget] = useState(String(profile.budget || 500));
  const [saving, setSaving] = useState(false);

  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        city,
        address,
        diet,
        allergens,
        budget: Number(budget) || 500,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    setTokenLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/profile/mcp-token', {
        method: 'POST',
        body: JSON.stringify({ label: 'Claude Desktop / Cursor / MCP Inspector' }),
      });
      setMcpToken(res.token);
    } finally {
      setTokenLoading(false);
    }
  };

  const mcpUrl = `${window.location.origin}/mcp`;

  const copyConfig = () => {
    if (!mcpToken) return;
    const cfg = JSON.stringify(
      {
        mcpServers: {
          twiggy: {
            url: mcpUrl,
            headers: { Authorization: `Bearer ${mcpToken}` },
          },
        },
      },
      null,
      2
    );
    navigator.clipboard.writeText(cfg);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E8E1D7] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EFEAE2] px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-[#1C1917]">Profile &amp; Safety Rules</h2>
            <p className="text-xs text-[#78716C]">{profile.email || profile.displayName}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FAF8F5] hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#44403C]">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#E8E1D7] bg-[#FAF8F5] px-3 text-xs focus:border-[#E8590C] focus:bg-white focus:outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#44403C]">Default Budget (₹)</label>
              <input
                type="number"
                min={50}
                max={20000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="h-9 w-full rounded-lg border border-[#E8E1D7] bg-[#FAF8F5] px-3 text-xs focus:border-[#E8590C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#44403C]">Delivery Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House / Flat, Street, Landmark"
              className="h-9 w-full rounded-lg border border-[#E8E1D7] bg-[#FAF8F5] px-3 text-xs focus:border-[#E8590C] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#44403C]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" /> Diet Preference (enforced on every cart item)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {DIETS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDiet(d.value)}
                  className={`rounded-xl border px-3 py-2 text-left transition ${
                    diet === d.value
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                      : 'border-[#E8E1D7] bg-white text-[#57534E] hover:border-[#D6CEC3]'
                  }`}
                >
                  <div className="text-xs font-bold">{d.label}</div>
                  <div className="text-[10px] opacity-75">{d.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#44403C]">
              Allergens to block automatically
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize transition ${
                      active
                        ? 'border-red-600 bg-red-50 text-red-700'
                        : 'border-[#E8E1D7] bg-[#FAF8F5] text-[#57534E] hover:bg-[#EFEAE2]'
                    }`}
                  >
                    {active ? `✕ ${a.replace('_', ' ')}` : a.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Connect external AI assistant (MCP) */}
          <div className="rounded-xl border border-[#E8E1D7] bg-[#FAF8F5] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#E8590C]" />
                <div>
                  <h3 className="text-xs font-bold text-[#1C1917]">Connect Claude, Cursor, or ChatGPT</h3>
                  <p className="text-[10px] text-[#78716C]">Endpoint: {mcpUrl}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGenerateToken}
                disabled={tokenLoading}
                className="rounded-lg bg-[#1C1917] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#E8590C] disabled:opacity-50"
              >
                {tokenLoading ? 'Generating…' : mcpToken ? 'Regenerate' : 'Get Token'}
              </button>
            </div>
            {mcpToken && (
              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 font-mono text-[10px] text-[#1C1917] ring-1 ring-[#E8E1D7]">
                  <span className="truncate">{mcpToken}</span>
                  <button
                    type="button"
                    onClick={copyConfig}
                    className="inline-flex shrink-0 items-center gap-1 font-sans text-[10px] font-semibold text-[#E8590C]"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied ? 'Copied JSON' : 'Copy Config'}
                  </button>
                </div>
                <p className="text-[10px] text-[#78716C]">
                  Save this token now — it uses your exact diet and allergen guardrails over MCP.
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[#EFEAE2] pt-3">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:underline"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#E8E1D7] px-3.5 py-2 text-xs font-semibold text-[#57534E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#E8590C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D9480F] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
