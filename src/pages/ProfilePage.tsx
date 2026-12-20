import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  HeartPulse,
  Loader2,
  Pencil,
  Plus,
  QrCode,
  ShieldCheck,
  Trash2,
  UserCircle2,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { formatUserFacingError } from '../services/firebase';
import {
  addEmergencyContact,
  listEmergencyContacts,
  removeEmergencyContact,
  updateEmergencyContact,
  updateUserProfile,
} from '../services/profileService';
import type { BloodType, EmergencyContact } from '../types/models';
import { BLOOD_TYPES, LIMITS, sanitizePhoneInput } from '../utils/validation';

export const ProfilePage: React.FC = () => {
  const { user, profile, isEmailVerified, refreshProfile } = useAuth();

  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [bloodType, setBloodType] = useState<BloodType>(profile?.bloodType || '');
  const [allergies, setAllergies] = useState(profile?.allergies || '');
  const [medicalNotes, setMedicalNotes] = useState(profile?.medicalNotes || '');
  const [vehicleMakeModel, setVehicleMakeModel] = useState(profile?.vehicleMakeModel || '');
  const [vehiclePlate, setVehiclePlate] = useState(profile?.vehiclePlate || '');
  const [vehicleColor, setVehicleColor] = useState(profile?.vehicleColor || '');
  const [contactsShareConsent, setContactsShareConsent] = useState(
    Boolean(profile?.contactsShareConsent)
  );

  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(true);

  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactRel, setNewContactRel] = useState('');
  const [newContactPrimary, setNewContactPrimary] = useState(false);

  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editContactName, setEditContactName] = useState('');
  const [editContactPhone, setEditContactPhone] = useState('');
  const [editContactRel, setEditContactRel] = useState('');
  const [editContactPrimary, setEditContactPrimary] = useState(false);
  const [savingEditId, setSavingEditId] = useState<string | null>(null);

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [deletingContactId, setDeletingContactId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      setPhone(profile.phone || '');
      setBloodType(profile.bloodType || '');
      setAllergies(profile.allergies || '');
      setMedicalNotes(profile.medicalNotes || '');
      setVehicleMakeModel(profile.vehicleMakeModel || '');
      setVehiclePlate(profile.vehiclePlate || '');
      setVehicleColor(profile.vehicleColor || '');
      setContactsShareConsent(Boolean(profile.contactsShareConsent));
    }
  }, [profile]);

  const loadContacts = useCallback(async () => {
    if (!user || !isEmailVerified) {
      setContactsLoading(false);
      return;
    }
    setContactsLoading(true);
    try {
      const list = await listEmergencyContacts(user.uid);
      setContacts(list);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setContactsLoading(false);
    }
  }, [user, isEmailVerified]);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!isEmailVerified) {
      setError('Please verify your email address before updating your cloud profile.');
      return;
    }
    setSavingProfile(true);
    setError(null);
    setNotice(null);
    try {
      await updateUserProfile(user.uid, {
        name,
        phone,
        bloodType,
        allergies,
        medicalNotes,
        vehicleMakeModel,
        vehiclePlate,
        vehicleColor,
        contactsShareConsent,
      });
      await refreshProfile();
      setNotice('Profile, optional medical notes, and vehicle details saved.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleContactsConsent = async (checked: boolean) => {
    if (!user) return;
    if (!isEmailVerified) {
      setError('Please verify your email address before changing privacy consent settings.');
      return;
    }
    setContactsShareConsent(checked);
    setSavingConsent(true);
    setError(null);
    setNotice(null);
    try {
      await updateUserProfile(user.uid, { contactsShareConsent: checked });
      await refreshProfile();
      setNotice(
        checked
          ? 'Consent enabled. Sync your Emergency QR Card to include contacts for authorized responders.'
          : 'Consent revoked. Re-sync your Emergency QR Card to remove contacts immediately.'
      );
    } catch (err) {
      setContactsShareConsent(!checked);
      setError(formatUserFacingError(err));
    } finally {
      setSavingConsent(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!isEmailVerified) {
      setError('Please verify your email address before adding emergency contacts.');
      return;
    }
    setSavingContact(true);
    setError(null);
    setNotice(null);
    try {
      const created = await addEmergencyContact(user.uid, {
        name: newContactName,
        phone: newContactPhone,
        relationship: newContactRel,
        isPrimary: newContactPrimary,
      });
      setContacts((prev) => [...prev, created]);
      setNewContactName('');
      setNewContactPhone('');
      setNewContactRel('');
      setNewContactPrimary(false);
      setNotice('Emergency contact added.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSavingContact(false);
    }
  };

  const startEditingContact = (contact: EmergencyContact) => {
    setEditingContactId(contact.id);
    setEditContactName(contact.name);
    setEditContactPhone(contact.phone);
    setEditContactRel(contact.relationship || '');
    setEditContactPrimary(Boolean(contact.isPrimary));
    setError(null);
    setNotice(null);
  };

  const cancelEditingContact = () => {
    setEditingContactId(null);
    setEditContactName('');
    setEditContactPhone('');
    setEditContactRel('');
    setEditContactPrimary(false);
  };

  const handleSaveEditContact = async (e: React.FormEvent, contactId: string) => {
    e.preventDefault();
    if (!user) return;
    if (!isEmailVerified) {
      setError('Please verify your email address before editing emergency contacts.');
      return;
    }
    setSavingEditId(contactId);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateEmergencyContact(user.uid, contactId, {
        name: editContactName,
        phone: editContactPhone,
        relationship: editContactRel,
        isPrimary: editContactPrimary,
      });
      setContacts((prev) => prev.map((c) => (c.id === contactId ? updated : c)));
      cancelEditingContact();
      setNotice('Emergency contact updated. Re-sync your Emergency QR Card if shared.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setSavingEditId(null);
    }
  };

  const handleRemoveContact = async (contactId: string) => {
    if (!user) return;
    setDeletingContactId(contactId);
    setError(null);
    setNotice(null);
    try {
      await removeEmergencyContact(user.uid, contactId);
      setContacts((prev) => prev.filter((c) => c.id !== contactId));
      if (editingContactId === contactId) {
        cancelEditingContact();
      }
      setNotice('Emergency contact removed.');
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setDeletingContactId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B192C] text-white shrink-0">
          <UserCircle2 className="h-7 w-7" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-[#0B192C] truncate">
            {profile?.name || user?.displayName || 'Driver Profile'}
          </h2>
          <p className="text-sm text-slate-500 truncate">
            {user?.email} · {isEmailVerified ? 'Verified account' : 'Email verification pending'}
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900" role="status">
          <CheckCircle2 className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Personal & Optional Medical Form */}
      <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
      >
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-[#0B192C]">Personal Details</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Stored privately under your authenticated account only.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Full Name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              maxLength={LIMITS.NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
            />
          </div>

          <div>
            <label htmlFor="profile-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Phone Number
            </label>
            <input
              id="profile-phone"
              type="tel"
              maxLength={LIMITS.PHONE_MAX}
              value={phone}
              onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
              placeholder="+1 555 0100"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <HeartPulse className="h-4 w-4 text-[#DC2626]" />
            <h3 className="text-base font-bold text-[#0B192C]">Optional Medical Information</h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Optional personal notes only. Do not store regulated clinical or hospital records here.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-blood" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Blood Type
            </label>
            <select
              id="profile-blood"
              value={bloodType}
              onChange={(e) => setBloodType(e.target.value as BloodType)}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm focus:border-[#0B192C] focus:outline-none"
            >
              {BLOOD_TYPES.map((bt) => (
                <option key={bt || 'none'} value={bt}>
                  {bt || 'Not specified'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="profile-allergies" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Known Allergies
            </label>
            <input
              id="profile-allergies"
              type="text"
              maxLength={LIMITS.ALLERGIES_MAX}
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              placeholder="e.g., Penicillin, none known"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
            />
          </div>
        </div>

        <div>
          <label htmlFor="profile-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Additional Medical Notes
          </label>
          <textarea
            id="profile-notes"
            rows={3}
            maxLength={LIMITS.MEDICAL_NOTES_MAX}
            value={medicalNotes}
            onChange={(e) => setMedicalNotes(e.target.value)}
            placeholder="Optional responder instructions or conditions..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
          />
        </div>

        <div className="pt-3 border-t border-slate-100">
          <div className="flex items-center gap-2">
            <Car className="h-4 w-4 text-[#0B192C]" />
            <h3 className="text-base font-bold text-[#0B192C]">Optional Vehicle Details</h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Helps authorized responders identify your vehicle if you choose to share it on your Emergency QR Card.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="profile-vehicle-model" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Make &amp; Model
            </label>
            <input
              id="profile-vehicle-model"
              type="text"
              maxLength={100}
              value={vehicleMakeModel}
              onChange={(e) => setVehicleMakeModel(e.target.value)}
              placeholder="e.g., Toyota Corolla"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
            />
          </div>

          <div>
            <label htmlFor="profile-vehicle-plate" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Registration / Plate
            </label>
            <input
              id="profile-vehicle-plate"
              type="text"
              maxLength={30}
              value={vehiclePlate}
              onChange={(e) => setVehiclePlate(e.target.value)}
              placeholder="e.g., ABC-1234"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 font-mono text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
            />
          </div>

          <div>
            <label htmlFor="profile-vehicle-color" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Color
            </label>
            <input
              id="profile-vehicle-color"
              type="text"
              maxLength={40}
              value={vehicleColor}
              onChange={(e) => setVehicleColor(e.target.value)}
              placeholder="e.g., Silver"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm focus:border-[#0B192C] focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Link
            to="/qr-profile"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#0B192C] hover:underline"
          >
            <QrCode className="h-4 w-4" />
            Manage Emergency QR Card
          </Link>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
          >
            {savingProfile && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Profile
          </button>
        </div>
      </form>

      {/* Emergency Contacts Manager */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-[#0B192C]">Emergency Contacts</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Contacts appear on the Emergency screen for one-tap phone dialing.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={contactsShareConsent}
              disabled={savingConsent}
              onChange={(e) => void handleToggleContactsConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0B192C] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[#0B192C]">
                <ShieldCheck className="h-4 w-4 text-[#16A34A] shrink-0" />
                <span>Allow emergency contacts on my QR Profile</span>
                {savingConsent && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
              </div>
              <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                Contacts stay strictly private to your account unless you enable both this consent and the contacts visibility toggle on your Emergency QR Card. Only authorized responders or admins can read shared QR records. You can revoke consent anytime.
              </p>
            </div>
          </label>
        </div>

        {contactsLoading ? (
          <div className="py-4 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading contacts...
          </div>
        ) : contacts.length === 0 ? (
          <p className="text-sm text-slate-500">No emergency contacts added yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {contacts.map((contact) => {
              const isEditing = editingContactId === contact.id;
              return (
                <li key={contact.id} className="py-3.5">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => void handleSaveEditContact(e, contact.id)}
                      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                    >
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <input
                          type="text"
                          required
                          maxLength={LIMITS.NAME_MAX}
                          value={editContactName}
                          onChange={(e) => setEditContactName(e.target.value)}
                          placeholder="Contact name"
                          aria-label="Edit contact name"
                          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0B192C] focus:outline-none"
                        />
                        <input
                          type="tel"
                          required
                          maxLength={LIMITS.PHONE_MAX}
                          value={editContactPhone}
                          onChange={(e) => setEditContactPhone(sanitizePhoneInput(e.target.value))}
                          placeholder="Phone number"
                          aria-label="Edit contact phone"
                          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0B192C] focus:outline-none"
                        />
                        <input
                          type="text"
                          maxLength={LIMITS.RELATIONSHIP_MAX}
                          value={editContactRel}
                          onChange={(e) => setEditContactRel(e.target.value)}
                          placeholder="Relationship"
                          aria-label="Edit contact relationship"
                          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-[#0B192C] focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editContactPrimary}
                            onChange={(e) => setEditContactPrimary(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 accent-[#0B192C]"
                          />
                          Primary contact
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={cancelEditingContact}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <X className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingEditId === contact.id}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
                          >
                            {savingEditId === contact.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            Save
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0B192C]">
                          {contact.name}
                          {contact.isPrimary && (
                            <span className="ml-2 text-xs font-semibold text-[#16A34A]">
                              Primary
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          <span className="font-sans">{contact.relationship || 'Contact'} · </span>
                          {contact.phone}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditingContact(contact)}
                          aria-label={`Edit ${contact.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0B192C]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingContactId === contact.id}
                          onClick={() => void handleRemoveContact(contact.id)}
                          aria-label={`Remove ${contact.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#DC2626] disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <form onSubmit={(e) => void handleAddContact(e)} className="pt-4 border-t border-slate-100 space-y-4">
          <h4 className="text-sm font-bold text-[#0B192C]">Add Contact</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              maxLength={LIMITS.NAME_MAX}
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
              placeholder="Contact name"
              className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none"
            />
            <input
              type="tel"
              required
              maxLength={LIMITS.PHONE_MAX}
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(sanitizePhoneInput(e.target.value))}
              placeholder="Phone number"
              className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none"
            />
            <input
              type="text"
              maxLength={LIMITS.RELATIONSHIP_MAX}
              value={newContactRel}
              onChange={(e) => setNewContactRel(e.target.value)}
              placeholder="Relationship (e.g., Spouse)"
              className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm focus:border-[#0B192C] focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={newContactPrimary}
                onChange={(e) => setNewContactPrimary(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-[#0B192C]"
              />
              Set as primary contact
            </label>
            <button
              type="submit"
              disabled={savingContact}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B192C] px-5 py-2 text-sm font-semibold text-white hover:bg-[#132744] disabled:opacity-60"
            >
              {savingContact ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Add Contact
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
