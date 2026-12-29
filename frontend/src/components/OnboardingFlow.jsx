import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ChefHat,
  Loader2,
  Lock,
  Mail,
  SkipForward,
  User,
} from 'lucide-react';
import { auth, db, googleProvider } from '../firebase';

function formatFirebaseError(err) {
  const code = err?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Incorrect email or password.';
  }
  if (code === 'auth/user-not-found') {
    return 'No account found for this email. Switch to Create Account.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try Sign In.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Enable Email/Password or Google sign-in in Firebase Console, or click Skip Auth below.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by the browser. Please allow popups or use Email / Skip Auth.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Add this domain to Firebase Console → Authentication → Settings → Authorized domains, or test on localhost.';
  }
  return err?.message || 'Authentication failed. You can also skip for prototype demo.';
}

export default function OnboardingFlow({ step = 'auth', initialProfile, onSaveAuth, onComplete }) {
  const navigate = useNavigate();
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const [authForm, setAuthForm] = useState({
    name: initialProfile?.auth?.name || '',
    email: initialProfile?.auth?.email || '',
    password: '',
  });

  const [canteenForm, setCanteenForm] = useState({
    canteenName: initialProfile?.canteen?.canteenName || 'Campus Central Canteen',
    venueType: initialProfile?.canteen?.venueType || 'College Canteen',
    customVenueType: initialProfile?.canteen?.customVenueType || '',
    subCategory: initialProfile?.canteen?.subCategory || '',
    dietType: initialProfile?.canteen?.dietType || 'Both',
    city: initialProfile?.canteen?.city || 'Mumbai',
    countryCode: initialProfile?.canteen?.countryCode || 'IN',
    dailyCapacity: initialProfile?.canteen?.dailyCapacity || '250',
  });

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    const emailInput = authForm.email.trim().toLowerCase();
    const passInput = authForm.password;

    // Built-in Reviewer / Demo Manager account for Google Play review & testing
    if (
      authMode === 'signin' &&
      emailInput === 'reviewer@mealmind.in' &&
      passInput === 'MealMind@2026'
    ) {
      try {
        const userCred = await signInWithEmailAndPassword(auth, emailInput, passInput);
        const user = userCred.user;
        onSaveAuth?.({
          mode: 'firebase',
          uid: user.uid,
          name: user.displayName || 'Play Store Reviewer',
          email: user.email || emailInput,
        });
      } catch {
        onComplete({
          auth: {
            mode: 'demo',
            uid: 'reviewer-demo',
            name: 'Play Store Reviewer',
            email: 'reviewer@mealmind.in',
          },
          canteen: {
            canteenName: canteenForm.canteenName || 'Campus Central Canteen',
            venueType: canteenForm.venueType || 'College Canteen',
            city: canteenForm.city || 'Mumbai',
            countryCode: canteenForm.countryCode || 'IN',
            dailyCapacity: canteenForm.dailyCapacity || '250',
            skipped: false,
          },
        });
        setSubmitting(false);
        navigate('/plan');
        return;
      }
      setSubmitting(false);
      navigate('/plan');
      return;
    }

    try {
      let userCred;
      if (authMode === 'signup') {
        userCred = await createUserWithEmailAndPassword(
          auth,
          authForm.email.trim(),
          authForm.password
        );
        if (authForm.name.trim()) {
          await updateProfile(userCred.user, { displayName: authForm.name.trim() });
        }
      } else {
        userCred = await signInWithEmailAndPassword(
          auth,
          authForm.email.trim(),
          authForm.password
        );
      }

      const user = userCred.user;
      onSaveAuth?.({
        mode: 'firebase',
        uid: user.uid,
        name: user.displayName || authForm.name.trim() || user.email?.split('@')[0] || 'Manager',
        email: user.email || authForm.email.trim(),
      });
      navigate('/hoteldetails');
    } catch (err) {
      setFormError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setFormError(null);
    setSubmitting(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      onSaveAuth?.({
        mode: 'firebase',
        uid: user.uid,
        name: user.displayName || user.email?.split('@')[0] || 'Manager',
        email: user.email || '',
      });
      navigate('/hoteldetails');
    } catch (err) {
      setFormError(formatFirebaseError(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSkipAll() {
    onComplete({
      auth: { mode: 'skipped', name: 'Guest Manager', email: '' },
      canteen: {
        canteenName: 'Demo Canteen',
        venueType: 'College Canteen',
        city: 'Mumbai',
        countryCode: 'IN',
        dailyCapacity: '250',
        skipped: true,
      },
    });
    navigate('/plan');
  }

  function handleSkipAuthOnly() {
    setFormError(null);
    onSaveAuth?.({ mode: 'skipped', name: 'Guest Manager', email: '' });
    navigate('/hoteldetails');
  }

  async function handleCanteenSubmit(e) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    const activeAuth = initialProfile?.auth || {
      mode: 'skipped',
      name: 'Guest Manager',
      email: '',
    };

    try {
      if (activeAuth.mode === 'firebase' && activeAuth.uid) {
        // Persist canteen details to Firestore when signed in; fail-safe if rules aren't open yet
        await Promise.race([
          setDoc(
            doc(db, 'canteens', activeAuth.uid),
            {
              ...canteenForm,
              ownerEmail: activeAuth.email,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          ),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
        ]).catch(() => {});
      }
    } finally {
      setSubmitting(false);
      onComplete({
        auth: activeAuth,
        canteen: { ...canteenForm, skipped: false },
      });
      navigate('/plan');
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-sage-50 px-4 py-10 text-olive-900">
      <motion.div
        key={step}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="w-full max-w-md rounded-2xl border border-sage-200 bg-[#fffdf9] p-6 shadow-md sm:p-8"
      >
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="MealMind"
              className="h-11 w-auto shrink-0 object-contain"
            />
            <div>
              <h1 className="text-lg font-bold text-olive-900">MealMind</h1>
              <p className="text-xs text-sage-600">
                {step === 'auth' ? 'Firebase Manager Sign In' : 'Hotel / Canteen Details'}
              </p>
            </div>
          </div>
          <span className="rounded-md bg-saffron-100 px-2 py-0.5 text-xs font-semibold text-saffron-700">
            Prototype
          </span>
        </div>

        {formError && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            <span>{formError}</span>
          </div>
        )}

        {/* /auth */}
        {step === 'auth' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 rounded-xl bg-sage-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setAuthMode('signin');
                }}
                className={`rounded-lg py-2 transition ${
                  authMode === 'signin' ? 'bg-olive-700 text-white' : 'text-sage-700'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setAuthMode('signup');
                }}
                className={`rounded-lg py-2 transition ${
                  authMode === 'signup' ? 'bg-olive-700 text-white' : 'text-sage-700'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3.5 text-sm">
              {authMode === 'signup' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-olive-800">
                    Manager Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-sage-500" />
                    <input
                      type="text"
                      required
                      placeholder="Krishna Maurya"
                      value={authForm.name}
                      onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                      className="w-full rounded-xl border border-sage-300 bg-sage-50/40 py-2 pl-9 pr-3 focus:border-olive-600 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-olive-800">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-sage-500" />
                  <input
                    type="email"
                    required
                    placeholder="manager@canteen.in"
                    value={authForm.email}
                    onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                    className="w-full rounded-xl border border-sage-300 bg-sage-50/40 py-2 pl-9 pr-3 focus:border-olive-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-olive-800">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-sage-500" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={authForm.password}
                    onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    className="w-full rounded-xl border border-sage-300 bg-sage-50/40 py-2 pl-9 pr-3 focus:border-olive-600 focus:outline-none"
                  />
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-olive-700 py-2.5 font-semibold text-white hover:bg-olive-800 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Connecting Firebase...
                  </>
                ) : (
                  <>
                    {authMode === 'signup' ? 'Create Account' : 'Sign In'}
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </motion.button>
            </form>

            <div className="space-y-2 border-t border-sage-200 pt-4">
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-sage-300 bg-white py-2.5 text-sm font-semibold text-olive-900 shadow-2xs hover:bg-sage-50 disabled:opacity-60"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continue with Google
              </motion.button>
            </div>
          </div>
        )}

        {/* /hoteldetails */}
        {step === 'hoteldetails' && (
          <div className="space-y-4">
            <form onSubmit={handleCanteenSubmit} className="space-y-3.5 text-sm">
              <div>
                <label className="mb-1 block text-xs font-semibold text-olive-800">
                  Hotel / Canteen Name
                </label>
                <div className="relative">
                  <Building2 className="absolute left-3 top-2.5 h-4 w-4 text-sage-500" />
                  <input
                    type="text"
                    required
                    value={canteenForm.canteenName}
                    onChange={(e) =>
                      setCanteenForm({ ...canteenForm, canteenName: e.target.value })
                    }
                    className="w-full rounded-xl border border-sage-300 bg-sage-50/40 py-2 pl-9 pr-3 focus:border-olive-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-olive-800">Type</label>
                  <select
                    value={canteenForm.venueType}
                    onChange={(e) =>
                      setCanteenForm({ ...canteenForm, venueType: e.target.value })
                    }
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
                    value={canteenForm.dailyCapacity}
                    onChange={(e) =>
                      setCanteenForm({ ...canteenForm, dailyCapacity: e.target.value })
                    }
                    className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                  />
                </div>
              </div>

              {canteenForm.venueType === 'Others' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-olive-800">
                    Specify Type <span className="font-normal text-sage-600">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Hostel Mess, Food Truck, Bakery"
                    value={canteenForm.customVenueType}
                    onChange={(e) =>
                      setCanteenForm({ ...canteenForm, customVenueType: e.target.value })
                    }
                    className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-olive-800">
                  Sub-Categories <span className="font-normal text-sage-600">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g., South Indian, Tiffin, Fast Food, Thali"
                  value={canteenForm.subCategory}
                  onChange={(e) =>
                    setCanteenForm({ ...canteenForm, subCategory: e.target.value })
                  }
                  className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-olive-800">
                  Food Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {['Veg', 'Non-Veg', 'Both'].map((option) => {
                    const active = canteenForm.dietType === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setCanteenForm({ ...canteenForm, dietType: option })}
                        className={`rounded-xl border py-2 text-xs font-semibold transition ${
                          active
                            ? 'border-olive-700 bg-olive-700 text-white'
                            : 'border-sage-300 bg-sage-50/60 text-olive-900 hover:bg-sage-100'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-olive-800">City</label>
                  <input
                    type="text"
                    required
                    value={canteenForm.city}
                    onChange={(e) => setCanteenForm({ ...canteenForm, city: e.target.value })}
                    className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-olive-800">Country</label>
                  <select
                    value={canteenForm.countryCode}
                    onChange={(e) =>
                      setCanteenForm({ ...canteenForm, countryCode: e.target.value })
                    }
                    className="w-full rounded-xl border border-sage-300 bg-sage-50/40 px-2.5 py-2"
                  >
                    <option value="IN">IN</option>
                    <option value="DE">DE</option>
                    <option value="US">US</option>
                    <option value="GB">GB</option>
                  </select>
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-olive-700 py-2.5 font-semibold text-white hover:bg-olive-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save & Open Dashboard'}
                <ArrowRight className="h-4 w-4" />
              </motion.button>
            </form>

            <div className="flex items-center justify-between border-t border-sage-200 pt-3">
              <button
                type="button"
                onClick={() => navigate('/auth')}
                className="text-xs font-semibold text-sage-600 hover:text-olive-900"
              >
                ← Back to Auth
              </button>
              <button
                type="button"
                onClick={handleSkipAll}
                className="flex items-center gap-1 rounded-lg bg-saffron-100 px-3 py-1.5 text-xs font-bold text-saffron-700 hover:bg-saffron-200/70"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Skip Info
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
