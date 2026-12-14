import { useEffect, useState } from 'react';
import { Calendar, Camera, Clock, MapPin, Phone, User } from 'lucide-react';
import { formatDateDisplay, formatTime12h } from '../utils/timeUtils';
import { validateShootDetails } from '../utils/validation';

/**
 * Production Details editor section with live formatted date/time badges and inline validation.
 */
export function ShootDetailsForm({
  shoot,
  forceShowErrors = false,
  resetSignal = 0,
  onChangeField,
  onOpenImport,
}) {
  const [touched, setTouched] = useState({});

  useEffect(() => {
    setTouched({});
  }, [resetSignal]);

  const { errors } = validateShootDetails(shoot);

  const handleBlur = (field) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  };

  const getFieldError = (field) =>
    touched[field] || forceShowErrors ? errors[field] : '';

  const formattedDate = formatDateDisplay(shoot.shootDate);
  const formattedCallTime = formatTime12h(shoot.generalCallTime);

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

        {typeof onOpenImport === 'function' && (
          <button
            type="button"
            onClick={onOpenImport}
            className="neo-btn neo-btn-cream neo-btn-sm"
          >
            <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Upload Photo / AI Fill</span>
          </button>
        )}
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
    </section>
  );
}

export default ShootDetailsForm;

