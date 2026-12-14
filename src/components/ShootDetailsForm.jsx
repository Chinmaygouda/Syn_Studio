import { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Phone,
  ShieldAlert,
  User,
} from 'lucide-react';
import { formatDateDisplay, formatTimeDisplay } from '../utils/timeUtils';
import { validateShootDetails } from '../utils/validation';

function hasOptionalLogisticsData(shoot) {
  if (!shoot || typeof shoot !== 'object') return false;
  return Boolean(
    shoot.issuerName?.trim() ||
      shoot.issuerRole?.trim() ||
      shoot.shootDay?.trim() ||
      shoot.parkingInfo?.trim() ||
      shoot.hospitalInfo?.trim() ||
      shoot.productionNotes?.trim()
  );
}

/**
 * Production Details editor section with live formatted date/time badges, inline validation,
 * and collapsible Logistics, Safety & Issuer Info fields.
 */
export function ShootDetailsForm({
  shoot,
  timeFormat = '12h',
  forceShowErrors = false,
  resetSignal = 0,
  onChangeField,
}) {
  const [touched, setTouched] = useState({});
  const hasLogistics = hasOptionalLogisticsData(shoot);
  const [logisticsOpen, setLogisticsOpen] = useState(hasLogistics);

  useEffect(() => {
    setTouched({});
    setLogisticsOpen(hasOptionalLogisticsData(shoot));
  }, [resetSignal]);

  useEffect(() => {
    if (hasLogistics) {
      setLogisticsOpen(true);
    }
  }, [hasLogistics]);

  const { errors } = validateShootDetails(shoot);

  const handleBlur = (field) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const getFieldError = (field) =>
    touched[field] || forceShowErrors ? errors[field] : '';

  const formattedDate = formatDateDisplay(shoot.shootDate);
  const formattedCallTime = formatTimeDisplay(shoot.generalCallTime, timeFormat);

  const productionNameError = getFieldError('productionName');
  const shootDateError = getFieldError('shootDate');
  const generalCallTimeError = getFieldError('generalCallTime');
  const mainLocationError = getFieldError('mainLocation');
  const mainAddressError = getFieldError('mainAddress');
  const contactPhoneError = getFieldError('contactPhone');

  return (
    <section
      id="section-shoot-details"
      aria-labelledby="shoot-details-heading"
      className="neo-card p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b-2 border-[#202720]">
        <div>
          <span className="neo-badge neo-badge-cream mb-2">Section 1 · Required</span>
          <h2
            id="shoot-details-heading"
            className="font-display text-xl sm:text-2xl font-bold text-[#202720]"
          >
            Production Details
          </h2>
          <p className="text-sm text-[#4c574f] mt-1">
            Core shoot date, general call time, primary location, and production point of contact.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {/* Production Name */}
        <div className="md:col-span-2">
          <label htmlFor="shoot-production-name" className="neo-label">
            Production / Project Name <span aria-hidden="true">*</span>
          </label>
          <input
            id="shoot-production-name"
            type="text"
            required
            value={shoot.productionName}
            onChange={(e) => onChangeField('productionName', e.target.value)}
            onBlur={() => handleBlur('productionName')}
            placeholder="e.g. Project Alpha"
            aria-invalid={Boolean(productionNameError)}
            aria-describedby={
              productionNameError ? 'shoot-production-name-error' : undefined
            }
            className={`neo-input ${productionNameError ? 'neo-input-error' : ''}`}
          />
          {productionNameError && (
            <p id="shoot-production-name-error" className="neo-error-text" role="alert">
              {productionNameError}
            </p>
          )}
        </div>

        {/* Shoot Date */}
        <div>
          <label htmlFor="shoot-date" className="neo-label">
            Shoot Date <span aria-hidden="true">*</span>
          </label>
          <input
            id="shoot-date"
            type="date"
            required
            value={shoot.shootDate}
            onChange={(e) => onChangeField('shootDate', e.target.value)}
            onBlur={() => handleBlur('shootDate')}
            aria-invalid={Boolean(shootDateError)}
            aria-describedby={shootDateError ? 'shoot-date-error' : 'shoot-date-hint'}
            className={`neo-input ${shootDateError ? 'neo-input-error' : ''}`}
          />
          <div id="shoot-date-hint" className="mt-2 flex flex-wrap items-center gap-2">
            {formattedDate ? (
              <span className="neo-badge neo-badge-cream">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                {formattedDate}
              </span>
            ) : (
              <span className="text-xs text-[#59645d]">
                Displayed as calendar date with zero timezone shift.
              </span>
            )}
          </div>
          {shootDateError && (
            <p id="shoot-date-error" className="neo-error-text" role="alert">
              {shootDateError}
            </p>
          )}
        </div>

        {/* General Call Time */}
        <div>
          <label htmlFor="shoot-general-call-time" className="neo-label">
            General Call Time <span aria-hidden="true">*</span>
          </label>
          <input
            id="shoot-general-call-time"
            type="time"
            required
            value={shoot.generalCallTime}
            onChange={(e) => onChangeField('generalCallTime', e.target.value)}
            onBlur={() => handleBlur('generalCallTime')}
            aria-invalid={Boolean(generalCallTimeError)}
            aria-describedby={
              generalCallTimeError
                ? 'shoot-general-call-time-error'
                : 'shoot-general-call-time-hint'
            }
            className={`neo-input ${generalCallTimeError ? 'neo-input-error' : ''}`}
          />
          <div
            id="shoot-general-call-time-hint"
            className="mt-2 flex flex-wrap items-center gap-2"
          >
            {formattedCallTime ? (
              <span className="neo-badge neo-badge-cream">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {formattedCallTime}
              </span>
            ) : (
              <span className="text-xs text-[#59645d]">
                Crew &amp; unit call time (shown in 12-hour AM/PM on call sheet).
              </span>
            )}
          </div>
          {generalCallTimeError && (
            <p id="shoot-general-call-time-error" className="neo-error-text" role="alert">
              {generalCallTimeError}
            </p>
          )}
        </div>

        {/* Main Shooting Location */}
        <div className="md:col-span-2">
          <label htmlFor="shoot-main-location" className="neo-label">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4" aria-hidden="true" />
              Main Shooting Location <span aria-hidden="true">*</span>
            </span>
          </label>
          <input
            id="shoot-main-location"
            type="text"
            required
            value={shoot.mainLocation}
            onChange={(e) => onChangeField('mainLocation', e.target.value)}
            onBlur={() => handleBlur('mainLocation')}
            placeholder="e.g. Soundstage B — Riverside Studios"
            aria-invalid={Boolean(mainLocationError)}
            aria-describedby={
              mainLocationError ? 'shoot-main-location-error' : undefined
            }
            className={`neo-input ${mainLocationError ? 'neo-input-error' : ''}`}
          />
          {mainLocationError && (
            <p id="shoot-main-location-error" className="neo-error-text" role="alert">
              {mainLocationError}
            </p>
          )}
        </div>

        {/* Complete Main Address */}
        <div className="md:col-span-2">
          <label htmlFor="shoot-main-address" className="neo-label">
            Complete Shooting Address <span aria-hidden="true">*</span>
          </label>
          <textarea
            id="shoot-main-address"
            rows={3}
            required
            value={shoot.mainAddress}
            onChange={(e) => onChangeField('mainAddress', e.target.value)}
            onBlur={() => handleBlur('mainAddress')}
            placeholder="Street address, entry gate or basecamp parking instructions, city, state/ZIP"
            aria-invalid={Boolean(mainAddressError)}
            aria-describedby={
              mainAddressError ? 'shoot-main-address-error' : undefined
            }
            className={`neo-textarea ${mainAddressError ? 'neo-input-error' : ''}`}
          />
          {mainAddressError && (
            <p id="shoot-main-address-error" className="neo-error-text" role="alert">
              {mainAddressError}
            </p>
          )}
        </div>

        {/* Optional Contact Name */}
        <div>
          <label htmlFor="shoot-contact-name" className="neo-label">
            <span className="inline-flex items-center gap-1.5">
              <User className="w-4 h-4" aria-hidden="true" />
              Production Contact Name <span className="text-[#59645d] font-medium">(Optional)</span>
            </span>
          </label>
          <input
            id="shoot-contact-name"
            type="text"
            value={shoot.contactName}
            onChange={(e) => onChangeField('contactName', e.target.value)}
            placeholder="e.g. Maya Lin (1st AD)"
            className="neo-input"
          />
        </div>

        {/* Optional Contact Phone */}
        <div>
          <label htmlFor="shoot-contact-phone" className="neo-label">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="w-4 h-4" aria-hidden="true" />
              Production Contact Number{' '}
              <span className="text-[#59645d] font-medium">(Optional)</span>
            </span>
          </label>
          <input
            id="shoot-contact-phone"
            type="tel"
            value={shoot.contactPhone}
            onChange={(e) => onChangeField('contactPhone', e.target.value)}
            onBlur={() => handleBlur('contactPhone')}
            placeholder="e.g. +1 (555) 234-5678"
            aria-invalid={Boolean(contactPhoneError)}
            aria-describedby={
              contactPhoneError ? 'shoot-contact-phone-error' : undefined
            }
            className={`neo-input ${contactPhoneError ? 'neo-input-error' : ''}`}
          />
          {contactPhoneError && (
            <p id="shoot-contact-phone-error" className="neo-error-text" role="alert">
              {contactPhoneError}
            </p>
          )}
        </div>
      </div>

      {/* Collapsible Logistics, Safety & Issuer Info */}
      <div className="pt-2 border-t-2 border-[#d5d9d0] space-y-4">
        <button
          type="button"
          aria-expanded={logisticsOpen}
          onClick={() => setLogisticsOpen((prev) => !prev)}
          className="neo-btn neo-btn-cream neo-btn-sm"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {logisticsOpen
              ? '− Logistics, Safety & Issuer Info'
              : '+ Logistics, Safety & Issuer Info'}
          </span>
          {logisticsOpen ? (
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        {logisticsOpen && (
          <div className="p-4 sm:p-5 bg-[#f6f3e9] border-2 border-[#202720] grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="shoot-issuer-name" className="neo-label">
                Prepared By (Issuer Name)
              </label>
              <input
                id="shoot-issuer-name"
                type="text"
                value={shoot.issuerName || ''}
                onChange={(e) => onChangeField('issuerName', e.target.value)}
                placeholder="e.g. Alex Rivera"
                className="neo-input"
              />
            </div>

            <div>
              <label htmlFor="shoot-issuer-role" className="neo-label">
                Issuer Role
              </label>
              <input
                id="shoot-issuer-role"
                type="text"
                value={shoot.issuerRole || ''}
                onChange={(e) => onChangeField('issuerRole', e.target.value)}
                placeholder="e.g. 1st Assistant Director"
                className="neo-input"
              />
            </div>

            <div>
              <label htmlFor="shoot-day" className="neo-label">
                Shoot Day
              </label>
              <input
                id="shoot-day"
                type="text"
                value={shoot.shootDay || ''}
                onChange={(e) => onChangeField('shootDay', e.target.value)}
                placeholder="e.g. Day 1 of 4"
                className="neo-input"
              />
            </div>

            <div>
              <label htmlFor="shoot-hospital-info" className="neo-label">
                Nearest Hospital / Emergency Info
              </label>
              <input
                id="shoot-hospital-info"
                type="text"
                value={shoot.hospitalInfo || ''}
                onChange={(e) => onChangeField('hospitalInfo', e.target.value)}
                placeholder="e.g. City General Hospital · 120 Care Ave"
                className="neo-input"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="shoot-parking-info" className="neo-label">
                Parking / Base Camp Instructions
              </label>
              <textarea
                id="shoot-parking-info"
                rows={2}
                value={shoot.parkingInfo || ''}
                onChange={(e) => onChangeField('parkingInfo', e.target.value)}
                placeholder="Crew parking lot gate, unit truck staging, shuttle timing"
                className="neo-textarea min-h-[48px]"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="shoot-production-notes" className="neo-label">
                Production &amp; Safety Notes
              </label>
              <textarea
                id="shoot-production-notes"
                rows={2}
                value={shoot.productionNotes || ''}
                onChange={(e) => onChangeField('productionNotes', e.target.value)}
                placeholder="Safety briefings, weather cover, meal break notes, quiet zones"
                className="neo-textarea min-h-[48px]"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default ShootDetailsForm;

