import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { doc, setDoc } from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { Building2, CheckCircle2, LogOut, Save, User } from 'lucide-react';
import { auth, db } from '../firebase';

export default function ProfileSection({ profile, onUpdateProfile, onSignOut }) {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const [form, setForm] = useState({
    managerName: profile?.auth?.name || 'Guest Manager',
    canteenName: profile?.canteen?.canteenName || 'Demo Canteen',
    venueType: profile?.canteen?.venueType || 'College Canteen',
    customVenueType: profile?.canteen?.customVenueType || '',
    subCategory: profile?.canteen?.subCategory || '',
    dietType: profile?.canteen?.dietType || 'Both',
    dailyCapacity: profile?.canteen?.dailyCapacity || '250',
    city: profile?.canteen?.city || 'Mumbai',
    countryCode: profile?.canteen?.countryCode || 'IN',
  });

  useEffect(() => {
    setForm({
      managerName: profile?.auth?.name || 'Guest Manager',
      canteenName: profile?.canteen?.canteenName || 'Demo Canteen',
      venueType: profile?.canteen?.venueType || 'College Canteen',
      customVenueType: profile?.canteen?.customVenueType || '',
      subCategory: profile?.canteen?.subCategory || '',
      dietType: profile?.canteen?.dietType || 'Both',
      dailyCapacity: profile?.canteen?.dailyCapacity || '250',
      city: profile?.canteen?.city || 'Mumbai',
      countryCode: profile?.canteen?.countryCode || 'IN',
    });
  }, [profile]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);

    const updatedProfile = {
      auth: {
        ...(profile?.auth || { mode: 'skipped', email: '' }),
        name: form.managerName.trim() || 'Guest Manager',
      },
      canteen: {
        canteenName: form.canteenName.trim() || 'Demo Canteen',
        venueType: form.venueType,
        customVenueType: form.customVenueType.trim(),
        subCategory: form.subCategory.trim(),
        dietType: form.dietType,
        dailyCapacity: form.dailyCapacity,
        city: form.city.trim() || 'Mumbai',
        countryCode: form.countryCode,
        skipped: false,
      },
    };

    try {
      if (updatedProfile.auth.mode === 'firebase' && updatedProfile.auth.uid) {
        await Promise.race([
          setDoc(
            doc(db, 'canteens', updatedProfile.auth.uid),
            {
              ...updatedProfile.canteen,
              managerName: updatedProfile.auth.name,
              ownerEmail: updatedProfile.auth.email,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          ),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
        ]).catch(() => {});
      }
    } finally {
      onUpdateProfile(updatedProfile);
      setSaving(false);
      setSavedBanner(true);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {/* Account Card */}
      <div className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-5 shadow-2xs">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-olive-700 text-white">
            <User className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-olive-900">Account</h2>
            <span className="inline-block rounded-md bg-saffron-100 px-2 py-0.5 text-[11px] font-semibold text-saffron-700">
              {profile?.auth?.mode === 'firebase' ? 'Firebase Signed In' : 'Prototype Guest'}
            </span>
          </div>
        </div>

        <div className="space-y-2.5 rounded-xl border border-sage-200 bg-sage-50/70 p-3.5 text-xs">
          <div>
            <div className="text-sage-600">Manager</div>
            <div className="font-semibold text-olive-900">{form.managerName}</div>
          </div>
          <div>
            <div className="text-sage-600">Email</div>
            <div className="font-semibold text-olive-900">
              {profile?.auth?.email || 'Not signed in'}
            </div>
          </div>
          <div>
            <div className="text-sage-600">Venue Summary</div>
            <div className="font-semibold text-olive-900">
              {form.venueType === 'Others' && form.customVenueType
                ? form.customVenueType
                : form.venueType}{' '}
              • {form.dietType}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (onSignOut) {
              onSignOut();
            } else {
              signOut(auth).catch(() => {});
              navigate('/auth');
            }
          }}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-sage-300 bg-white py-2 text-xs font-semibold text-olive-900 hover:bg-sage-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          {profile?.auth?.mode === 'firebase' ? 'Sign Out / Switch Account' : 'Sign In with Firebase'}
        </button>
      </div>

      {/* Hotel / Canteen Details Form */}
      <div className="rounded-2xl border border-sage-200 bg-[#fffdf9] p-5 shadow-2xs lg:col-span-2">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-5 w-5 text-olive-700" />
            <h2 className="text-base font-bold text-olive-900">Hotel / Canteen Profile</h2>
          </div>
          {savedBanner && (
            <span className="flex items-center gap-1 rounded-lg bg-olive-100 px-2.5 py-1 text-xs font-semibold text-olive-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Profile Saved
            </span>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">
                Manager Name
              </label>
              <input
                type="text"
                value={form.managerName}
                onChange={(e) => setForm({ ...form, managerName: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">
                Hotel / Canteen Name
              </label>
              <input
                type="text"
                required
                value={form.canteenName}
                onChange={(e) => setForm({ ...form, canteenName: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">Type</label>
              <select
                value={form.venueType}
                onChange={(e) => setForm({ ...form, venueType: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              >
                <option>College Canteen</option>
                <option>Hotel</option>
                <option>Cloud Kitchen</option>
                <option>Corporate Cafeteria</option>
                <option>Restaurant</option>
                <option>Others</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">
                Daily Covers
              </label>
              <input
                type="number"
                min="10"
                value={form.dailyCapacity}
                onChange={(e) => setForm({ ...form, dailyCapacity: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">Food Type</label>
              <div className="grid grid-cols-3 gap-1">
                {['Veg', 'Non-Veg', 'Both'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setForm({ ...form, dietType: opt })}
                    className={`rounded-lg border py-2 text-xs font-semibold transition ${
                      form.dietType === opt
                        ? 'border-olive-700 bg-olive-700 text-white'
                        : 'border-sage-300 bg-white text-olive-900 hover:bg-sage-50'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {form.venueType === 'Others' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">
                Custom Type <span className="font-normal text-sage-600">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g., Hostel Mess, Food Truck"
                value={form.customVenueType}
                onChange={(e) => setForm({ ...form, customVenueType: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">
                Sub-Categories <span className="font-normal text-sage-600">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="South Indian, Tiffin..."
                value={form.subCategory}
                onChange={(e) => setForm({ ...form, subCategory: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">City</label>
              <input
                type="text"
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-olive-800">Country</label>
              <select
                value={form.countryCode}
                onChange={(e) => setForm({ ...form, countryCode: e.target.value })}
                className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
              >
                <option value="IN">IN</option>
                <option value="DE">DE</option>
                <option value="US">US</option>
                <option value="GB">GB</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 rounded-xl bg-olive-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-olive-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Profile'}
            </motion.button>
          </div>
        </form>
      </div>
    </div>
  );
}
