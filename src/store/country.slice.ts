import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { useAppDispatch, useAppSelector } from '../hooks/useAppStore';

export type CountryCode = 'CA' | 'US' | 'AU';

export interface CountryEntry {
  code: CountryCode;
  name: string;
}

export const COUNTRIES: ReadonlyArray<CountryEntry> = [
  { code: 'CA', name: 'Canada' },
  { code: 'US', name: 'USA' },
  { code: 'AU', name: 'Australia' },
];

const STORAGE_KEY = 'simca:country';
const DEFAULT_CODE: CountryCode = 'CA';

interface CountryState {
  code: CountryCode;
}

function loadInitial(): CountryState {
  if (typeof window === 'undefined') return { code: DEFAULT_CODE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'CA' || raw === 'US' || raw === 'AU') return { code: raw };
  } catch {
    // ignore — fall through to default (e.g. private-mode without storage access)
  }
  return { code: DEFAULT_CODE };
}

const countrySlice = createSlice({
  name: 'country',
  initialState: loadInitial(),
  reducers: {
    setCountry(state, action: PayloadAction<CountryCode>) {
      state.code = action.payload;
      try {
        window.localStorage.setItem(STORAGE_KEY, action.payload);
      } catch {
        // Storage may be denied (private mode, quota); selection still works
        // in-memory for the rest of the session.
      }
    },
  },
});

export const { setCountry } = countrySlice.actions;
export const countryReducer = countrySlice.reducer;

/**
 * Convenience hook — returns the current code, the matched country entry,
 * and a setter. Use anywhere instead of wiring up `useAppSelector` +
 * `useAppDispatch` boilerplate at every call site.
 */
export function useCountry(): {
  code: CountryCode;
  country: CountryEntry;
  setCountry: (code: CountryCode) => void;
} {
  const code = useAppSelector((s) => s.country.code);
  const dispatch = useAppDispatch();
  const country = COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];
  return {
    code,
    country,
    setCountry: (c: CountryCode) => dispatch(setCountry(c)),
  };
}
