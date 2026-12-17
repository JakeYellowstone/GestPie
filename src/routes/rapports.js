/** Rapports PDF / Excel filtrables par période (module 6.7). */
const router = require('express').Router();
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const pool = require('../config/db');
const { periode, taux } = require('../utils/helpers');

// ------------------------------------------------------------------
// Charte graphique — source de vérité unique pour PDF et Excel
// ------------------------------------------------------------------
const COULEURS = {
  vert: '#0B6E4F',
  vertVif: '#009E60',
  orange: '#F77F00',
  encre: '#12241B',
  gris: '#5A6B60',
  grisClair: '#8A9A90',
  bordure: '#DCE6DF',
  zebra: '#F2F6F3',
};
// Mêmes teintes, en ARGB pour ExcelJS.
const ARGB = {
  vert: 'FF0B6E4F',
  orange: 'FFF77F00',
  blanc: 'FFFFFFFF',
  gris: 'FF5A6B60',
  bordure: 'FFDCE6DF',
  zebra: 'FFF2F6F3',
  teinteVert: 'FFEAF4EF',
  teinteOrange: 'FFFDF0E2',
};

// Intl.NumberFormat('fr-FR') sépare les milliers par une espace fine insécable (U+202F) que
// la police standard de pdfkit (WinAnsi) ne sait pas représenter : on la remplace par une espace normale.
const fmtFCFA = (n) => new Intl.NumberFormat('fr-FR').format(Number(n || 0)).replace(/[  ]/g, ' ') + ' FCFA';
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—');
const libellePeriode = (req) => {
  const { from, to } = req.query;
  if (from && to) return `Période du ${fmtDate(from)} au ${fmtDate(to)}`;
  if (from) return `Depuis le ${fmtDate(from)}`;
  if (to) return `Jusqu'au ${fmtDate(to)}`;
  return 'Toutes périodes confondues';
};
const banqueLabel = (b) => (b === 'coris' ? 'Coris Meso Finance' : b === 'afg' ? 'AFG Bank' : (b || '—'));

/** Agrégats communs aux deux formats de rapport. */
async function collecter(req) {
  const p = periode(req, 'h.date_changement');
  const [ev] = await pool.query(
    `SELECT entite, nouveau_statut statut, COUNT(DISTINCT entite_id) n
     FROM historique_statuts h WHERE 1=1 ${p.clause}
     GROUP BY entite, nouveau_statut`,
    p.params
  );
  const e = { jeune: {}, gie: {} };
  ev.forEach((r) => { e[r.entite][r.statut] = r.n; });
  const j = e.jeune, g = e.gie;
  const testes = (j.test_reussi || 0) + (j.test_echoue || 0);
  const passesComite = (g.certifie || 0) + (g.non_certifie || 0);

  const pf = periode(req, 'gg.date_financement');
  const [[fin]] = await pool.query(
    `SELECT COUNT(*) nb, COALESCE(SUM(montant_financement),0) montant
     FROM gies gg WHERE statut='finance' AND date_financement IS NOT NULL ${pf.clause}`, pf.params
  );
  const [finances] = await pool.query(
    `SELECT gg.code, gg.nom, gg.secteur, gg.localite, gg.banque, gg.montant_financement, gg.date_financement
     FROM gies gg WHERE gg.statut='finance' AND gg.date_financement IS NOT NULL ${pf.clause}
     ORDER BY gg.date_financement DESC`, pf.params
  );
  const [[obj]] = await pool.query("SELECT valeur FROM parametres WHERE cle='objectif_annuel'");
  const [[formes]] = await pool.query(
    `SELECT COUNT(DISTINCT entite_id) n FROM historique_statuts
     WHERE entite='jeune' AND nouveau_statut='test_reussi'`
  );

  // Valeurs "brutes" — réutilisées pour les cartes de synthèse du PDF.
  const k = {
    objectifAnnuel: Number(obj.valeur) || 0,
    jeunesFormes: formes.n,
    tauxAtteinte: taux(formes.n, Number(obj.valeur)),
    candidatures: j.inscrit || 0,
    preselectionnes: j.preselectionne || 0,
    interviewes: j.interviewe || 0,
    admis: j.admis || 0,
    tauxParticipation: taux(j.interviewe || 0, j.preselectionne || 0),
    tauxSelection: taux(j.admis || 0, j.interviewe || 0),
    enFormation: j.en_formation || 0,
    abandons: j.abandon_capacitation || 0,
    tauxAbandon: taux(j.abandon_capacitation || 0, (j.abandon_capacitation || 0) + testes),
    testReussis: j.test_reussi || 0,
    testEchoues: j.test_echoue || 0,
    tauxReussite: taux(j.test_reussi || 0, testes),
    gieCrees: g.en_incubation || 0,
    gieComite: g.devant_comite || 0,
    gieCertifies: g.certifie || 0,
    tauxCertification: taux(g.certifie || 0, passesComite),
    comptesOuverts: g.compte_ouvert || 0,
    formalises: g.formalise || 0,
    gieFinances: fin.nb,
    montantDecaisse: Number(fin.montant) || 0,
  };

  return {
    kpis: k,
    indicateurs: [
      ['Objectif annuel de jeunes à former', k.objectifAnnuel],
      ['Jeunes formés (test réussi, cumul)', k.jeunesFormes],
      ["Niveau d'atteinte de l'objectif", k.tauxAtteinte + ' %'],
      ['Candidatures reçues', k.candidatures],
      ['Candidats présélectionnés', k.preselectionnes],
      ['Candidats interviewés', k.interviewes],
      ['Admis en capacitation', k.admis],
      ['Taux de participation aux entretiens', k.tauxParticipation + ' %'],
      ['Taux de sélection', k.tauxSelection + ' %'],
      ['Jeunes entrés en formation', k.enFormation],
      ['Abandons en capacitation', k.abandons],
      ["Taux d'abandon en capacitation", k.tauxAbandon + ' %'],
      ['Tests réussis / échoués', `${k.testReussis} / ${k.testEchoues}`],
      ['Taux de réussite au test', k.tauxReussite + ' %'],
      ['GIE créés', k.gieCrees],
      ['GIE passés devant le comité', k.gieComite],
      ['GIE certifiés', k.gieCertifies],
      ['Taux de certification des GIE', k.tauxCertification + ' %'],
      ['Comptes bancaires ouverts', k.comptesOuverts],
      ['Entreprises formalisées', k.formalises],
      ['GIE financés', k.gieFinances],
      ['Montant total décaissé', fmtFCFA(k.montantDecaisse)],
    ],
    finances,
  };
}

// ==================================================================
// Rapport PDF
// ==================================================================
router.get('/pdf', async (req, res, next) => {
  try {
    const { kpis: k, indicateurs, finances } = await collecter(req);
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: {
      Title: 'GestPie — Rapport d\'activité du PIE',
      Author: 'GestPie',
      Subject: libellePeriode(req),
    } });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="GestPie_Rapport_${new Date().toISOString().slice(0, 10)}.pdf"`);
    doc.pipe(res);

    const PAGE_W = doc.page.width;
    const PAGE_H = doc.page.height;
    const MARGIN = 40;
    const CONTENT_W = PAGE_W - MARGIN * 2;
    const BOTTOM = PAGE_H - 56; // réserve la place du pied de page

    /** Ajoute une page si l'espace restant est insuffisant, et rejoue au besoin un en-tête de tableau. */
    function checkPage(needed, redraw) {
      if (doc.y + needed > BOTTOM) {
        doc.addPage();
        doc.y = MARGIN;
        if (redraw) redraw();
      }
    }

    function sectionTitle(text, color) {
      checkPage(34);
      doc.moveDown(0.6);
      doc.font('Helvetica-Bold').fontSize(12.5).fillColor(color).text(text, MARGIN, doc.y, { width: CONTENT_W });
      doc.moveDown(0.2);
      doc.moveTo(MARGIN, doc.y).lineTo(MARGIN + CONTENT_W, doc.y).lineWidth(1.2).strokeColor(color).stroke();
      doc.moveDown(0.5);
    }

    // ---- Bandeau d'en-tête -----------------------------------------
    const BANNER_H = 108;
    doc.rect(0, 0, PAGE_W, BANNER_H).fill(COULEURS.vert);
    doc.rect(0, BANNER_H, PAGE_W / 3, 4).fill(COULEURS.orange);
    doc.rect(PAGE_W / 3, BANNER_H, PAGE_W / 3, 4).fill('#FFFFFF');
    doc.rect((2 * PAGE_W) / 3, BANNER_H, PAGE_W / 3, 4).fill(COULEURS.vertVif);

    // Monogramme (pas de logo image disponible dans le projet)
    const badgeR = 25;
    const badgeCX = MARGIN + badgeR;
    const badgeCY = BANNER_H / 2 - 4;
    doc.circle(badgeCX, badgeCY, badgeR).fill('#FFFFFF');
    doc.fillColor(COULEURS.vert).font('Helvetica-Bold').fontSize(15)
      .text('PIE', badgeCX - badgeR, badgeCY - 7, { width: badgeR * 2, align: 'center' });

    const textX = badgeCX + badgeR + 16;
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20)
      .text("Rapport d'activité du PIE", textX, 24, { width: 300 });
    doc.font('Helvetica').fontSize(9.5).fillColor('#DCEFE4')
      .text("Pôle d'Innovation Entrepreneuriale · PSIEJ-CI", textX, 50, { width: 300 });
    doc.text('Sélection · Capacitation · Incubation · Accélération', textX, 63, { width: 300 });

    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#FFFFFF')
      .text(libellePeriode(req), MARGIN, 30, { width: CONTENT_W, align: 'right' });
    doc.font('Helvetica').fontSize(8.5).fillColor('#DCEFE4')
      .text(`Généré le ${new Date().toLocaleDateString('fr-FR')}`, MARGIN, 44, { width: CONTENT_W, align: 'right' });

    doc.y = BANNER_H + 24;

    // ---- Cartes de synthèse -----------------------------------------
    const kpiDefs = [
      { label: 'Jeunes formés', value: String(k.jeunesFormes), sub: `Objectif annuel : ${k.objectifAnnuel}`, accent: COULEURS.vert },
      { label: "Taux d'atteinte objectif", value: k.tauxAtteinte + ' %', sub: 'de l\'objectif annuel', accent: COULEURS.vertVif },
      { label: 'Taux de sélection', value: k.tauxSelection + ' %', sub: `${k.admis} admis / ${k.interviewes} interviewés`, accent: COULEURS.orange },
      { label: 'GIE certifiés', value: String(k.gieCertifies), sub: `${k.gieComite} passés en comité`, accent: COULEURS.vert },
      { label: 'GIE financés', value: String(k.gieFinances), sub: 'sur la période', accent: COULEURS.orange },
      { label: 'Montant décaissé', value: fmtFCFA(k.montantDecaisse), sub: 'cumul des financements', accent: COULEURS.vertVif, small: true },
    ];
    const gap = 10;
    const cardW = (CONTENT_W - gap * 2) / 3;
    const cardH = 64;
    const cardsTop = doc.y;
    kpiDefs.forEach((c, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = MARGIN + col * (cardW + gap);
      const y = cardsTop + row * (cardH + gap);
      doc.roundedRect(x, y, cardW, cardH, 4).fillAndStroke('#FFFFFF', COULEURS.bordure);
      doc.rect(x, y + 2, 3.5, cardH - 4).fill(c.accent);
      doc.fillColor(COULEURS.gris).font('Helvetica-Bold').fontSize(7.5)
        .text(c.label.toUpperCase(), x + 14, y + 10, { width: cardW - 22 });
      doc.fillColor(COULEURS.encre).font('Helvetica-Bold').fontSize(c.small ? 13.5 : 19)
        .text(c.value, x + 14, y + 23, { width: cardW - 22 });
      doc.fillColor(COULEURS.grisClair).font('Helvetica').fontSize(7)
        .text(c.sub, x + 14, y + (c.small ? 41 : 44), { width: cardW - 22 });
    });
    doc.y = cardsTop + 2 * cardH + gap + 8;

    // ---- Tableau détaillé des indicateurs ----------------------------
    sectionTitle('Détail des indicateurs de pilotage', COULEURS.vert);
    const rowH = 19;
    const colValW = 150;
    const colLabW = CONTENT_W - colValW;
    function indicateursHeader() {
      const y = doc.y;
      doc.rect(MARGIN, y, CONTENT_W, rowH + 2).fill(COULEURS.vert);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5)
        .text('INDICATEUR', MARGIN + 10, y + 6, { width: colLabW - 10 })
        .text('VALEUR', MARGIN + colLabW, y + 6, { width: colValW - 10, align: 'right' });
      doc.y = y + rowH + 2;
    }
    indicateursHeader();
    indicateurs.forEach(([label, val], i) => {
      checkPage(rowH, indicateursHeader);
      const y = doc.y;
      if (i % 2 === 0) doc.rect(MARGIN, y, CONTENT_W, rowH).fill(COULEURS.zebra);
      doc.fillColor(COULEURS.encre).font('Helvetica').fontSize(9)
        .text(label, MARGIN + 10, y + 5, { width: colLabW - 20, height: rowH - 6, ellipsis: true });
      doc.font('Helvetica-Bold').fillColor(COULEURS.vert)
        .text(String(val), MARGIN + colLabW, y + 5, { width: colValW - 10, height: rowH - 6, align: 'right', ellipsis: true });
      doc.moveTo(MARGIN, y + rowH).lineTo(MARGIN + CONTENT_W, y + rowH).lineWidth(0.5).strokeColor(COULEURS.bordure).stroke();
      doc.y = y + rowH;
    });

    // ---- GIE financés sur la période ---------------------------------
    if (finances.length) {
      sectionTitle('GIE financés sur la période', COULEURS.orange);
      const cols = [
        { key: 'code', label: 'CODE', w: 74 },
        { key: 'nom', label: 'GIE', w: 96 },
        { key: 'secteur', label: 'SECTEUR', w: 62 },
        { key: 'localite', label: 'LOCALITÉ', w: 50 },
        { key: 'banque', label: 'BANQUE', w: 92 },
        { key: 'montant', label: 'MONTANT', w: 75, align: 'right' },
        { key: 'date', label: 'FINANCÉ LE', w: 66, align: 'right' },
      ];
      function finHeader() {
        const y = doc.y;
        doc.rect(MARGIN, y, CONTENT_W, rowH + 2).fill(COULEURS.orange);
        let x = MARGIN;
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5);
        cols.forEach((c) => {
          doc.text(c.label, x + 6, y + 6, { width: c.w - 8, height: rowH - 8, align: c.align || 'left', ellipsis: true });
          x += c.w;
        });
        doc.y = y + rowH + 2;
      }
      checkPage((rowH + 2) + rowH); // pas d'en-tête de tableau orpheline en bas de page
      finHeader();
      finances.forEach((f, i) => {
        checkPage(rowH, finHeader);
        const y = doc.y;
        if (i % 2 === 0) doc.rect(MARGIN, y, CONTENT_W, rowH).fill(COULEURS.zebra);
        let x = MARGIN;
        const vals = {
          code: f.code,
          nom: f.nom,
          secteur: f.secteur,
          localite: f.localite,
          banque: banqueLabel(f.banque),
          montant: fmtFCFA(f.montant_financement),
          date: fmtDate(f.date_financement),
        };
        doc.font('Helvetica').fontSize(8).fillColor(COULEURS.encre);
        cols.forEach((c) => {
          doc.font(c.key === 'code' ? 'Helvetica-Bold' : 'Helvetica')
            .text(String(vals[c.key] ?? ''), x + 6, y + 5, { width: c.w - 8, height: rowH - 6, align: c.align || 'left', ellipsis: true });
          x += c.w;
        });
        doc.moveTo(MARGIN, y + rowH).lineTo(MARGIN + CONTENT_W, y + rowH).lineWidth(0.5).strokeColor(COULEURS.bordure).stroke();
        doc.y = y + rowH;
      });
    }

    // ---- Pied de page sur toutes les pages ---------------------------
    // Le texte est dessiné dans la marge basse : sans l'option `height`, pdfkit compare
    // sa position à page.maxY() (borne par la marge) et ajoute une page vide à chaque appel.
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.moveTo(MARGIN, PAGE_H - 46).lineTo(PAGE_W - MARGIN, PAGE_H - 46)
        .lineWidth(0.5).strokeColor(COULEURS.bordure).stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor(COULEURS.grisClair)
        .text("GestPie · Pôle d'Innovation Entrepreneuriale", MARGIN, PAGE_H - 36, { width: CONTENT_W / 2, height: 20 });
      doc.text(`Page ${i + 1 - range.start} / ${range.count}`, MARGIN, PAGE_H - 36, { width: CONTENT_W, align: 'right', height: 20 });
    }
    doc.end();
  } catch (e) { next(e); }
});

// ==================================================================
// Rapport Excel
// ==================================================================
const BORDURE_FINE = { style: 'thin', color: { argb: ARGB.bordure } };
const BORD_TOUT = { top: BORDURE_FINE, left: BORDURE_FINE, bottom: BORDURE_FINE, right: BORDURE_FINE };

function styleEntete(row, argbFond) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: ARGB.blanc }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argbFond } };
    cell.border = BORD_TOUT;
    cell.alignment = { vertical: 'middle' };
  });
  row.height = 20;
}

function styleTitre(ws, cellRef, mergeRange, texte, argbTexte, taille) {
  ws.mergeCells(mergeRange);
  const cell = ws.getCell(cellRef);
  cell.value = texte;
  cell.font = { bold: true, size: taille, color: { argb: argbTexte } };
  cell.alignment = { vertical: 'middle' };
}

router.get('/excel', async (req, res, next) => {
  try {
    const { indicateurs, finances } = await collecter(req);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'GestPie';
    wb.created = new Date();
    wb.title = "Rapport d'activité du PIE";

    // ---------------------------------------------------------------
    // Feuille 1 — Synthèse
    // ---------------------------------------------------------------
    const ws = wb.addWorksheet('Synthèse', {
      properties: { defaultColWidth: 20 },
      pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    ws.columns = [{ width: 46 }, { width: 26 }];

    ws.mergeCells('A1:B1');
    ws.getRow(1).height = 26;
    ws.getCell('A1').value = 'GestPie — Rapport d\'activité du PIE';
    ws.getCell('A1').font = { bold: true, size: 15, color: { argb: ARGB.blanc } };
    ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.vert } };
    ws.getCell('A1').alignment = { vertical: 'middle', indent: 1 };
    ws.getCell('B1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.vert } };

    ws.mergeCells('A2:B2');
    ws.getRow(2).height = 18;
    ws.getCell('A2').value = `${libellePeriode(req)} · Généré le ${new Date().toLocaleDateString('fr-FR')}`;
    ws.getCell('A2').font = { italic: true, size: 9.5, color: { argb: ARGB.gris } };
    ws.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.teinteVert } };
    ws.getCell('A2').alignment = { vertical: 'middle', indent: 1 };
    ws.getCell('B2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.teinteVert } };

    ws.addRow([]);
    const headSynth = ws.addRow(['Indicateur', 'Valeur']);
    styleEntete(headSynth, ARGB.vert);

    indicateurs.forEach(([l, v], i) => {
      const r = ws.addRow([l, v]);
      r.getCell(1).border = BORD_TOUT;
      r.getCell(2).border = BORD_TOUT;
      r.getCell(2).alignment = { horizontal: 'right' };
      if (typeof v === 'number') r.getCell(2).numFmt = '#,##0';
      if (i % 2 === 0) {
        r.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.zebra } }; });
      }
    });
    ws.views = [{ state: 'frozen', ySplit: 4 }];

    // ---------------------------------------------------------------
    // Feuille 2 — Bénéficiaires (période sur date de candidature)
    // ---------------------------------------------------------------
    const p = periode(req, 'j.date_candidature');
    const wj = wb.addWorksheet('Bénéficiaires', {
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    wj.columns = [
      { key: 'code', width: 14 }, { key: 'nom', width: 18 }, { key: 'prenoms', width: 20 },
      { key: 'sexe', width: 8 }, { key: 'telephone', width: 15 }, { key: 'commune', width: 16 },
      { key: 'date_candidature', width: 14 }, { key: 'statut', width: 22 },
      { key: 'score_test', width: 10 }, { key: 'gie', width: 24 },
    ];
    styleTitre(wj, 'A1', 'A1:J1', 'GestPie — Bénéficiaires', ARGB.blanc, 14);
    wj.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.orange } };
    wj.getRow(1).height = 24;
    for (let col = 2; col <= 10; col++) wj.getCell(1, col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.orange } };
    styleTitre(wj, 'A2', 'A2:J2', `${libellePeriode(req)} · Filtré sur la date de candidature`, ARGB.gris, 9.5);
    wj.getCell('A2').font = { italic: true, size: 9.5, color: { argb: ARGB.gris } };
    for (let col = 1; col <= 10; col++) wj.getCell(2, col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.teinteOrange } };

    const headBenef = wj.addRow(['Code', 'Nom', 'Prénoms', 'Sexe', 'Téléphone', 'Commune', 'Candidature', 'Statut', 'Note test', 'GIE']);
    styleEntete(headBenef, ARGB.orange);
    const headBenefRow = headBenef.number;

    const [jeunes] = await pool.query(
      `SELECT j.code, j.nom, j.prenoms, j.sexe, j.telephone, j.commune, j.date_candidature, j.statut, j.score_test,
              NULLIF(TRIM(CONCAT(COALESCE(g.code,''),' ',COALESCE(g.nom,''))), '') gie
       FROM jeunes j LEFT JOIN gies g ON g.id = j.gie_id WHERE 1=1 ${p.clause}
       ORDER BY j.date_candidature DESC`, p.params
    );
    jeunes.forEach((r, i) => {
      const row = wj.addRow({
        ...r,
        date_candidature: r.date_candidature ? new Date(r.date_candidature) : null,
        score_test: r.score_test != null ? Number(r.score_test) : null,
      });
      row.eachCell({ includeEmpty: true }, (c) => { c.border = BORD_TOUT; });
      row.getCell('date_candidature').numFmt = 'dd/mm/yyyy';
      row.getCell('sexe').alignment = { horizontal: 'center' };
      row.getCell('score_test').alignment = { horizontal: 'center' };
      row.getCell('score_test').numFmt = '0.00';
      if (i % 2 === 0) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.zebra } }; });
    });
    wj.views = [{ state: 'frozen', ySplit: headBenefRow }];
    wj.autoFilter = { from: { row: headBenefRow, column: 1 }, to: { row: headBenefRow, column: 10 } };

    // ---------------------------------------------------------------
    // Feuille 3 — GIE (période sur date de constitution)
    // ---------------------------------------------------------------
    const pg = periode(req, 'g.date_constitution');
    const wg = wb.addWorksheet('GIE', {
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    wg.columns = [
      { key: 'code', width: 14 }, { key: 'nom', width: 26 }, { key: 'secteur', width: 22 },
      { key: 'localite', width: 16 }, { key: 'date_constitution', width: 14 }, { key: 'statut', width: 16 },
      { key: 'nb_membres', width: 10 }, { key: 'banque', width: 18 },
      { key: 'montant_financement', width: 18 }, { key: 'date_financement', width: 16 },
    ];
    styleTitre(wg, 'A1', 'A1:J1', 'GestPie — GIE', ARGB.blanc, 14);
    wg.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.vert } };
    wg.getRow(1).height = 24;
    for (let col = 2; col <= 10; col++) wg.getCell(1, col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.vert } };
    styleTitre(wg, 'A2', 'A2:J2', `${libellePeriode(req)} · Filtré sur la date de constitution`, ARGB.gris, 9.5);
    wg.getCell('A2').font = { italic: true, size: 9.5, color: { argb: ARGB.gris } };
    for (let col = 1; col <= 10; col++) wg.getCell(2, col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.teinteVert } };

    const headGie = wg.addRow(['Code', 'Nom', 'Secteur', 'Localité', 'Constitution', 'Statut', 'Membres', 'Banque', 'Montant financé', 'Date financement']);
    styleEntete(headGie, ARGB.vert);
    const headGieRow = headGie.number;

    const [gies] = await pool.query(
      `SELECT g.code, g.nom, g.secteur, g.localite, g.date_constitution, g.statut,
              (SELECT COUNT(*) FROM jeunes j WHERE j.gie_id=g.id) nb_membres,
              g.banque, g.montant_financement, g.date_financement
       FROM gies g WHERE 1=1 ${pg.clause} ORDER BY g.date_constitution DESC`, pg.params
    );
    gies.forEach((r, i) => {
      const row = wg.addRow({
        ...r,
        banque: banqueLabel(r.banque),
        date_constitution: r.date_constitution ? new Date(r.date_constitution) : null,
        date_financement: r.date_financement ? new Date(r.date_financement) : null,
        montant_financement: r.montant_financement != null ? Number(r.montant_financement) : null,
      });
      row.eachCell({ includeEmpty: true }, (c) => { c.border = BORD_TOUT; });
      row.getCell('date_constitution').numFmt = 'dd/mm/yyyy';
      row.getCell('date_financement').numFmt = 'dd/mm/yyyy';
      row.getCell('montant_financement').numFmt = '#,##0 "FCFA"';
      row.getCell('nb_membres').alignment = { horizontal: 'center' };
      if (i % 2 === 0) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB.zebra } }; });
    });
    wg.views = [{ state: 'frozen', ySplit: headGieRow }];
    wg.autoFilter = { from: { row: headGieRow, column: 1 }, to: { row: headGieRow, column: 10 } };

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="GestPie_Rapport_${new Date().toISOString().slice(0, 10)}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  } catch (e) { next(e); }
});

module.exports = router;
