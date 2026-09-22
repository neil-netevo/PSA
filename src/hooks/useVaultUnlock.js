import { useState, useRef, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";

const UNLOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Shared vault unlock state: re-authenticates the current user, holds a
 * short-lived server-issued capability token, and provides reveal/copy
 * helpers that pass the token to the vaultAccess backend function.
 */
export function useVaultUnlock() {
  const { user } = useAuth();
  const [unlocked, setUnlocked] = useState(false);
  const [unlockExpiry, setUnlockExpiry] = useState(null);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showUnlockForm, setShowUnlockForm] = useState(false);
  const tokenRef = useRef(null);

  const lock = () => {
    setUnlocked(false);
    setUnlockExpiry(null);
    tokenRef.current = null;
  };

  // Auto-lock after expiry
  useEffect(() => {
    if (!unlockExpiry) return;
    const ms = unlockExpiry - Date.now();
    if (ms <= 0) { lock(); return; }
    const t = setTimeout(lock, ms);
    return () => clearTimeout(t);
  }, [unlockExpiry]);

  const unlock = async () => {
    setUnlocking(true);
    setUnlockError("");
    try {
      const res = await base44.functions.invoke("vaultAccess", {
        action: "unlock",
        email: user?.email,
        password: passwordInput,
      });
      if (res.data?.verified && res.data?.token) {
        tokenRef.current = res.data.token;
        setUnlocked(true);
        setUnlockExpiry(Date.now() + UNLOCK_DURATION_MS);
        setShowUnlockForm(false);
        setPasswordInput("");
      } else {
        setUnlockError(res.data?.error || "Invalid credentials");
      }
    } catch (err) {
      setUnlockError(err.response?.data?.error || "Unlock failed");
    } finally {
      setUnlocking(false);
    }
  };

  const cancelUnlock = () => {
    setShowUnlockForm(false);
    setPasswordInput("");
    setUnlockError("");
  };

  // Decrypt a single credential's password (requires unlock)
  const reveal = async (cred) => {
    if (!unlocked || !tokenRef.current) return null;
    const res = await base44.functions.invoke("vaultAccess", {
      action: "decrypt",
      ciphertext: cred.encrypted_password,
      credentialId: cred.id,
      credentialName: cred.name,
      vault_token: tokenRef.current,
    });
    return res.data?.plaintext || "";
  };

  // Audit-log a copy (requires unlock)
  const logCopy = (cred) => {
    if (!tokenRef.current) return;
    base44.functions.invoke("vaultAccess", {
      action: "copy",
      credentialId: cred.id,
      credentialName: cred.name,
      vault_token: tokenRef.current,
    }).catch(() => {});
  };

  return {
    unlocked, unlocking, unlockError, passwordInput, setPasswordInput,
    showUnlockForm, setShowUnlockForm, unlock, cancelUnlock, lock,
    reveal, logCopy, tokenRef,
  };
}