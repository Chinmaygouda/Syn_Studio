import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  formatDateDisplay,
  formatTimeDisplay,
  sortCastChronologically,
  sortScenesChronologically,
} from './timeUtils.js';

const COLOR_INK = [32, 39, 32]; // #202720
const COLOR_MUTED = [89, 100, 93]; // #59645d
const COLOR_GOLD = [249, 219, 101]; // #f9db65
const COLOR_CREAM = [255, 241, 191]; // #fff1bf
const COLOR_PAPER = [255, 253, 245]; // #fffdf5
const COLOR_SAGE = [231, 241, 232]; // #e7f1e8
const COLOR_SAND = [239, 233, 214]; // #efe9d6
const COLOR_RULE = [187, 194, 187]; // #bbc2bb

function safeText(value) {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function slugifyFilenamePart(value) {
  return safeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

/**
 * Builds a filesystem-safe PDF filename for a call sheet snapshot,
 * e.g. "project_alpha_call_sheet_2026-12-20.pdf" or fallback "setsync_call_sheet.pdf".
 */
export function buildCallSheetPdfFilename(snapshot) {
  const shoot = snapshot && typeof snapshot === 'object' ? snapshot.shoot || {} : {};
  const slug = slugifyFilenamePart(shoot.productionName);
  const shootDate = safeText(shoot.shootDate);
  const hasIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(shootDate);

  if (slug && hasIsoDate) return `${slug}_call_sheet_${shootDate}.pdf`;
  if (slug) return `${slug}_call_sheet.pdf`;
  if (hasIsoDate) return `setsync_call_sheet_${shootDate}.pdf`;
  return 'setsync_call_sheet.pdf';
}

function resolveRequiredCastForScene(scene, sortedCast) {
  if (Array.isArray(scene.requiredCast) && scene.requiredCast.length > 0) {
    return scene.requiredCast;
  }
  const sceneId = safeText(scene.id);
  const sceneNum = safeText(scene.sceneNumber).toLowerCase();
  return sortedCast.filter((member) => {
    if (sceneId && Array.isArray(member.sceneIds) && member.sceneIds.includes(sceneId)) {
      return true;
    }
    if (Array.isArray(member.assignedScenes)) {
      return member.assignedScenes.some(
        (assigned) =>
          (sceneId && safeText(assigned?.id) === sceneId) ||
          (sceneNum && safeText(assigned?.sceneNumber).toLowerCase() === sceneNum)
      );
    }
    return false;
  });
}

function formatGeneratedTimestamp(iso) {
  const clean = safeText(iso);
  if (!clean) return '';
  const dt = new Date(clean);
  if (Number.isNaN(dt.getTime())) return clean;
  return dt.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Generates an A4 portrait vector PDF document for a SetSync call sheet snapshot.
 * Returns { doc, filename }.
 */
export function generateCallSheetPdf(snapshot, { timeFormat = '12h' } = {}) {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('A valid generated call sheet snapshot is required to export PDF.');
  }

  const activeFormat = timeFormat === '24h' ? '24h' : '12h';
  const shoot = snapshot.shoot && typeof snapshot.shoot === 'object' ? snapshot.shoot : {};
  const sortedScenes = sortScenesChronologically(
    Array.isArray(snapshot.scenes) ? snapshot.scenes : []
  );
  const sortedCast = sortCastChronologically(
    Array.isArray(snapshot.cast) ? snapshot.cast : []
  );

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 34;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 42;
  let y = margin;

  const ensureSpace = (neededHeight) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = margin;
    }
  };

  const drawSectionHeading = (title) => {
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...COLOR_INK);
    doc.text(title.toUpperCase(), margin, y);
    y += 5;
    doc.setDrawColor(...COLOR_INK);
    doc.setLineWidth(1.2);
    doc.line(margin, y, margin + contentWidth, y);
    y += 10;
  };

  const drawBoxCard = ({ fillRgb, title, bodyLines, subtitle = '' }) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const wrapped = [];
    for (const line of bodyLines) {
      const clean = safeText(line);
      if (!clean) continue;
      wrapped.push(...doc.splitTextToSize(clean, contentWidth - 20));
    }
    const headerLines = title ? 1 : 0;
    const subLines = subtitle ? doc.splitTextToSize(subtitle, contentWidth - 20) : [];
    const boxHeight =
      14 +
      headerLines * 14 +
      subLines.length * 11 +
      wrapped.length * 12 +
      (wrapped.length > 0 ? 4 : 0);

    ensureSpace(boxHeight + 8);
    doc.setFillColor(...fillRgb);
    doc.setDrawColor(...COLOR_INK);
    doc.setLineWidth(1.2);
    doc.rect(margin, y, contentWidth, boxHeight, 'FD');

    let textY = y + 16;
    if (title) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...COLOR_INK);
      doc.text(title, margin + 10, textY);
      textY += 14;
    }
    if (subLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(subLines, margin + 10, textY);
      textY += subLines.length * 11;
    }
    if (wrapped.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...COLOR_INK);
      doc.text(wrapped, margin + 10, textY);
    }

    y += boxHeight + 8;
  };

  // --- SECTION A: PRODUCTION HEADER ---
  const shootDay = safeText(shoot.shootDay);
  const generatedLabel = formatGeneratedTimestamp(snapshot.generatedAt);

  doc.setFillColor(...COLOR_GOLD);
  doc.setDrawColor(...COLOR_INK);
  doc.setLineWidth(1.5);
  doc.rect(margin, y, contentWidth, 24, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_INK);
  doc.text('SETSYNC PRODUCTION CALL SHEET', margin + 10, y + 15.5);

  const rightHeaderBits = [];
  if (shootDay) rightHeaderBits.push(shootDay);
  if (generatedLabel) rightHeaderBits.push(`Generated ${generatedLabel}`);
  if (rightHeaderBits.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(rightHeaderBits.join('  |  '), margin + contentWidth - 10, y + 15.5, {
      align: 'right',
    });
  }
  y += 36;

  // Production Name
  const prodName = safeText(shoot.productionName) || 'Untitled Production';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...COLOR_INK);
  const prodLines = doc.splitTextToSize(prodName, contentWidth);
  doc.text(prodLines, margin, y);
  y += prodLines.length * 20 + 2;

  // Optional Issued By attribution
  const issuerName = safeText(shoot.issuerName);
  const issuerRole = safeText(shoot.issuerRole);
  if (issuerName || issuerRole) {
    const issuerDisplay =
      issuerName && issuerRole ? `${issuerName} (${issuerRole})` : issuerName || issuerRole;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLOR_MUTED);
    const issuerLines = doc.splitTextToSize(
      `Issued by: ${issuerDisplay} — Self-reported issuer details; verify unfamiliar links with your production office.`,
      contentWidth
    );
    doc.text(issuerLines, margin, y);
    y += issuerLines.length * 11 + 4;
  }

  // General Call & Main Location Summary Box
  const formattedDate =
    formatDateDisplay(shoot.shootDate) || safeText(shoot.shootDate) || '—';
  const formattedCallTime =
    formatTimeDisplay(shoot.generalCallTime, activeFormat) || '—';
  const mainLoc = safeText(shoot.mainLocation) || '—';
  const mainAddr = safeText(shoot.mainAddress) || '—';
  const contactName = safeText(shoot.contactName);
  const contactPhone = safeText(shoot.contactPhone);
  const contactStr =
    contactName || contactPhone
      ? [contactName, contactPhone].filter(Boolean).join(' · ')
      : '';

  const headerRows = [
    `Shoot Date: ${formattedDate}    |    General Production Call: ${formattedCallTime}`,
    `Main Location: ${mainLoc}`,
    `Address: ${mainAddr}`,
  ];
  if (contactStr) {
    headerRows.push(`Production Contact: ${contactStr}`);
  }

  drawBoxCard({
    fillRgb: COLOR_PAPER,
    title: '',
    bodyLines: headerRows,
  });

  // Important Schedule Information Callout (Section E)
  drawBoxCard({
    fillRgb: COLOR_CREAM,
    title: 'IMPORTANT SCHEDULE INFORMATION',
    bodyLines: [
      `General Production Call (${formattedCallTime}) is when crew and base operations open. Scene Shooting Times show when each scene rolls on set. Individual Actor Reporting Times may differ from General Call Time — follow your personal reporting time below.`,
    ],
  });

  // Optional Production & Safety Notices
  const prodNotes = safeText(shoot.productionNotes);
  if (prodNotes) {
    drawBoxCard({
      fillRgb: COLOR_CREAM,
      title: 'PRODUCTION & SAFETY NOTICES',
      bodyLines: [prodNotes],
    });
  }

  // --- SECTION B: DAILY SHOOTING SCHEDULE ---
  drawSectionHeading('Daily Shooting Schedule');

  const sceneRows = sortedScenes.map((scene) => {
    const reqCast = resolveRequiredCastForScene(scene, sortedCast);
    const castLabel =
      reqCast.length > 0
        ? reqCast
            .map((c) => {
              const name = safeText(c.actorName);
              const role = safeText(c.characterName);
              return role ? `${name} (${role})` : name;
            })
            .filter(Boolean)
            .join(', ')
        : '—';

    const locName = safeText(scene.resolvedLocation || scene.location || mainLoc);
    const locAddr = safeText(scene.resolvedAddress || scene.address || mainAddr);
    const venueTag = scene.useMainLocation === false ? '[Off-Site]' : '[Main Base]';

    return [
      safeText(scene.sceneNumber) || '—',
      safeText(scene.description) || '—',
      formatTimeDisplay(scene.scheduledTime, activeFormat) || '—',
      `${locName} ${venueTag}\n${locAddr}`,
      castLabel,
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 42 },
    head: [['Scene #', 'Description', 'Time', 'Location & Address', 'Required Cast']],
    body: sceneRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: COLOR_INK,
      lineColor: COLOR_RULE,
      lineWidth: 0.5,
      cellPadding: 5,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: COLOR_SAGE,
      textColor: COLOR_INK,
      fontStyle: 'bold',
      lineColor: COLOR_INK,
      lineWidth: 0.75,
    },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: 'bold' },
      1: { cellWidth: 145 },
      2: { cellWidth: 56, fontStyle: 'bold' },
      3: { cellWidth: 145 },
      4: { cellWidth: 'auto' },
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y) + 18;

  // --- SECTION C: CAST REPORTING SCHEDULE ---
  drawSectionHeading('Cast Reporting Schedule');

  if (sortedCast.length === 0) {
    drawBoxCard({
      fillRgb: COLOR_PAPER,
      title: '',
      bodyLines: ['No cast members scheduled yet.'],
    });
  } else {
    const castRows = sortedCast.map((member) => {
      const assignedList = Array.isArray(member.assignedScenes)
        ? member.assignedScenes
            .map((s) => safeText(s?.sceneNumber))
            .filter(Boolean)
            .map((num) => `Sc. ${num}`)
        : [];
      return [
        safeText(member.actorName) || '—',
        safeText(member.characterName) || '—',
        formatTimeDisplay(member.callTime, activeFormat) || '—',
        assignedList.length > 0 ? assignedList.join(', ') : '—',
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 42 },
      head: [['Actor', 'Character', 'Report Time', 'Assigned Scenes']],
      body: castRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: COLOR_INK,
        lineColor: COLOR_RULE,
        lineWidth: 0.5,
        cellPadding: 5,
        valign: 'top',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: COLOR_SAND,
        textColor: COLOR_INK,
        fontStyle: 'bold',
        lineColor: COLOR_INK,
        lineWidth: 0.75,
      },
      columnStyles: {
        0: { cellWidth: 135, fontStyle: 'bold' },
        1: { cellWidth: 135 },
        2: { cellWidth: 74, fontStyle: 'bold' },
        3: { cellWidth: 'auto' },
      },
    });

    y = (doc.lastAutoTable?.finalY ?? y) + 18;
  }

  // --- SECTION D: LOCATION & LOGISTICS INFORMATION ---
  drawSectionHeading('Location & Logistics Information');

  const locations = snapshot.locations && typeof snapshot.locations === 'object' ? snapshot.locations : {};
  const mainMeta = locations.main && typeof locations.main === 'object' ? locations.main : {};
  drawBoxCard({
    fillRgb: COLOR_PAPER,
    title: `Main Shooting Base: ${safeText(mainMeta.name) || mainLoc}`,
    bodyLines: [safeText(mainMeta.address) || mainAddr],
  });

  const additionalLocs = Array.isArray(locations.additional) ? locations.additional : [];
  for (const extra of additionalLocs) {
    const locTitle = safeText(extra?.location);
    const locAddress = safeText(extra?.address);
    const sceneNums = Array.isArray(extra?.sceneNumbers)
      ? extra.sceneNumbers.map(safeText).filter(Boolean)
      : [];
    if (!locTitle && !locAddress) continue;
    drawBoxCard({
      fillRgb: COLOR_PAPER,
      title: `Additional Off-Site Unit: ${locTitle || 'Separate Location'}`,
      subtitle: sceneNums.length > 0 ? `Scenes: ${sceneNums.join(', ')}` : '',
      bodyLines: [locAddress || '—'],
    });
  }

  const parkingInfo = safeText(shoot.parkingInfo);
  if (parkingInfo) {
    drawBoxCard({
      fillRgb: COLOR_SAGE,
      title: 'Parking / Base Camp Instructions',
      bodyLines: [parkingInfo],
    });
  }

  const hospitalInfo = safeText(shoot.hospitalInfo);
  if (hospitalInfo) {
    drawBoxCard({
      fillRgb: COLOR_CREAM,
      title: 'Nearest Hospital / Emergency Info',
      bodyLines: [hospitalInfo],
    });
  }

  // --- FOOTER ON EVERY PAGE ---
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    doc.setPage(pageNum);
    doc.setDrawColor(...COLOR_RULE);
    doc.setLineWidth(0.75);
    doc.line(margin, pageHeight - 28, margin + contentWidth, pageHeight - 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(
      `SetSync Call Sheet · Page ${pageNum} of ${totalPages}`,
      margin,
      pageHeight - 16
    );
    doc.text(
      `Time Format: ${activeFormat.toUpperCase()}`,
      margin + contentWidth,
      pageHeight - 16,
      { align: 'right' }
    );
  }

  return {
    doc,
    filename: buildCallSheetPdfFilename(snapshot),
  };
}

/**
 * Generates and triggers an immediate browser download of the call sheet PDF.
 * Returns { ok: true, filename }.
 */
export function downloadCallSheetPdf(snapshot, options = {}) {
  const { doc, filename } = generateCallSheetPdf(snapshot, options);
  doc.save(filename);
  return { ok: true, filename };
}
