/** Rapports PDF / Excel filtrables par période (module 6.7). */
const router = require('express').Router();
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const pool = require('../config/db');
const { periode, taux } = require('../utils/helpers');

const ORANGE = '#F77F00';
const VERT = '#0B6E4F';
const ENCRE = '#12241B';

const fmtFCFA = (n) => new Intl.NumberFormat('fr-FR').format(Number(n || 0)) + ' FCFA';
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—');
const libellePeriode = (req) => {
  const { from, to } = req.query;
  if (from && to) return `Période du ${fmtDate(from)} au ${fmtDate(to)}`;
  if (from) return `Depuis le ${fmtDate(from)}`;
  if (to) return `Jusqu'au ${fmtDate(to)}`;
  return 'Toutes périodes confondues';
};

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

  return {
    indicateurs: [
      ['Objectif annuel de jeunes à former', obj.valeur],
      ['Jeunes formés (test réussi, cumul)', formes.n],
      ['Niveau d\'atteinte de l\'objectif', taux(formes.n, Number(obj.valeur)) + ' %'],
      ['Candidatures reçues', j.inscrit || 0],
      ['Candidats présélectionnés', j.preselectionne || 0],
      ['Candidats interviewés', j.interviewe || 0],
      ['Admis en capacitation', j.admis || 0],
      ['Taux de participation aux entretiens', taux(j.interviewe || 0, j.preselectionne || 0) + ' %'],
      ['Taux de sélection', taux(j.admis || 0, j.interviewe || 0) + ' %'],
      ['Jeunes entrés en formation', j.en_formation || 0],
      ['Abandons en capacitation', j.abandon_capacitation || 0],
      ['Taux d\'abandon en capacitation', taux(j.abandon_capacitation || 0, (j.abandon_capacitation || 0) + testes) + ' %'],
      ['Tests réussis / échoués', `${j.test_reussi || 0} / ${j.test_echoue || 0}`],
      ['Taux de réussite au test', taux(j.test_reussi || 0, testes) + ' %'],
      ['GIE créés', g.en_incubation || 0],
      ['GIE passés devant le comité', g.devant_comite || 0],
      ['GIE certifiés', g.certifie || 0],
      ['Taux de certification des GIE', taux(g.certifie || 0, passesComite) + ' %'],
      ['Comptes bancaires ouverts', g.compte_ouvert || 0],
      ['Entreprises formalisées', g.formalise || 0],
      ['GIE financés', fin.nb],
      ['Montant total décaissé', fmtFCFA(fin.montant)],
    ],
    finances,
  };
}

// ------------------------------------------------------------------
// Rapport PDF
// ------------------------------------------------------------------
router.get('/pdf', async (req, res, next) => {
  try {
    const { indicateurs, finances } = await collecter(req);
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="GestPie_Rapport_${new Date().toISOString().slice(0, 10)}.pdf"`);
    doc.pipe(res);

    // Bandeau tricolore
    const w = doc.page.width;
    doc.rect(0, 0, w / 3, 8).fill(ORANGE);
    doc.rect(w / 3, 0, w / 3, 8).fill('#FFFFFF');
    doc.rect((2 * w) / 3, 0, w / 3, 8).fill(VERT);

    doc.moveDown(1.5);
    doc.fillColor(ENCRE).font('Helvetica-Bold').fontSize(20).text('GestPie — Rapport d\'activité du PIE');
    doc.moveDown(0.2);
    doc.font('Helvetica').fontSize(11).fillColor('#5A6B60')
      .text('Suivi des bénéficiaires du PSIEJ-CI — Sélection · Capacitation · Incubation · Accélération');
    doc.text(libellePeriode(req) + ` · Généré le ${new Date().toLocaleDateString('fr-FR')}`);
    doc.moveDown(1);

    // Tableau des indicateurs
    doc.font('Helvetica-Bold').fontSize(13).fillColor(VERT).text('Indicateurs de pilotage');
    doc.moveDown(0.4);
    const startX = doc.x;
    indicateurs.forEach(([label, val], i) => {
      const y = doc.y;
      if (y > doc.page.height - 90) doc.addPage();
      if (i % 2 === 0) doc.rect(startX - 6, doc.y - 3, 505, 20).fill('#F2F6F3');
      doc.fillColor(ENCRE).font('Helvetica').fontSize(10).text(label, startX, doc.y, { width: 340, continued: false });
      doc.font('Helvetica-Bold').fillColor(VERT)
        .text(String(val), startX + 350, doc.y - 12, { width: 150, align: 'right' });
      doc.moveDown(0.35);
    });

    // Financements
    if (finances.length) {
      doc.moveDown(1);
      doc.font('Helvetica-Bold').fontSize(13).fillColor(ORANGE).text('GIE financés sur la période');
      doc.moveDown(0.4);
      finances.forEach((f) => {
        if (doc.y > doc.page.height - 80) doc.addPage();
        doc.font('Helvetica-Bold').fontSize(10).fillColor(ENCRE)
          .text(`${f.code} — ${f.nom}`, { continued: true })
          .font('Helvetica').fillColor('#5A6B60')
          .text(`   ${f.secteur} · ${f.localite}`);
        doc.font('Helvetica').fontSize(10).fillColor(ENCRE)
          .text(`Banque : ${f.banque === 'coris' ? 'Coris Meso Finance' : 'AFG Bank'} · Montant : ${fmtFCFA(f.montant_financement)} · Financé le ${fmtDate(f.date_financement)}`);
        doc.moveDown(0.4);
      });
    }

    // Pied de page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.font('Helvetica').fontSize(8).fillColor('#8A9A90')
        .text(`GestPie · Pôle d'Innovation Entrepreneuriale · Page ${i + 1}/${range.count}`,
          48, doc.page.height - 40, { align: 'center', width: doc.page.width - 96 });
    }
    doc.end();
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------
// Rapport Excel
// ------------------------------------------------------------------
router.get('/excel', async (req, res, next) => {
  try {
    const { indicateurs, finances } = await collecter(req);
    const p = periode(req, 'j.date_candidature');

    const wb = new ExcelJS.Workbook();
    wb.creator = 'GestPie';

    // Feuille 1 — Indicateurs
    const ws = wb.addWorksheet('Indicateurs', { properties: { defaultColWidth: 20 } });
    ws.columns = [{ width: 48 }, { width: 24 }];
    ws.mergeCells('A1:B1');
    ws.getCell('A1').value = 'GestPie — Rapport d\'activité du PIE';
    ws.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF0B6E4F' } };
    ws.getCell('A2').value = libellePeriode(req);
    ws.getCell('A2').font = { italic: true, color: { argb: 'FF5A6B60' } };
    ws.addRow([]);
    const head = ws.addRow(['Indicateur', 'Valeur']);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B6E4F' } }; });
    indicateurs.forEach(([l, v], i) => {
      const r = ws.addRow([l, v]);
      if (i % 2 === 0) r.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F6F3' } }; });
    });

    // Feuille 2 — Bénéficiaires (période sur date de candidature)
    const wj = wb.addWorksheet('Bénéficiaires');
    wj.columns = [
      { header: 'Code', key: 'code', width: 14 }, { header: 'Nom', key: 'nom', width: 16 },
      { header: 'Prénoms', key: 'prenoms', width: 18 }, { header: 'Sexe', key: 'sexe', width: 6 },
      { header: 'Téléphone', key: 'telephone', width: 14 }, { header: 'Commune', key: 'commune', width: 14 },
      { header: 'Candidature', key: 'date_candidature', width: 12 }, { header: 'Statut', key: 'statut', width: 20 },
      { header: 'Note test', key: 'score_test', width: 10 }, { header: 'GIE', key: 'gie', width: 22 },
    ];
    wj.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wj.getRow(1).eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF77F00' } }; });
    const [jeunes] = await pool.query(
      `SELECT j.code, j.nom, j.prenoms, j.sexe, j.telephone, j.commune, j.date_candidature, j.statut, j.score_test,
              CONCAT(COALESCE(g.code,''),' ',COALESCE(g.nom,'')) gie
       FROM jeunes j LEFT JOIN gies g ON g.id = j.gie_id WHERE 1=1 ${p.clause}
       ORDER BY j.date_candidature DESC`, p.params
    );
    jeunes.forEach((r) => wj.addRow(r));

    // Feuille 3 — GIE
    const pg = periode(req, 'g.date_constitution');
    const wg = wb.addWorksheet('GIE');
    wg.columns = [
      { header: 'Code', key: 'code', width: 14 }, { header: 'Nom', key: 'nom', width: 24 },
      { header: 'Secteur', key: 'secteur', width: 22 }, { header: 'Localité', key: 'localite', width: 14 },
      { header: 'Constitution', key: 'date_constitution', width: 12 }, { header: 'Statut', key: 'statut', width: 16 },
      { header: 'Membres', key: 'nb_membres', width: 9 }, { header: 'Banque', key: 'banque', width: 10 },
      { header: 'Montant financé', key: 'montant_financement', width: 16 },
      { header: 'Date financement', key: 'date_financement', width: 14 },
    ];
    wg.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wg.getRow(1).eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B6E4F' } }; });
    const [gies] = await pool.query(
      `SELECT g.code, g.nom, g.secteur, g.localite, g.date_constitution, g.statut,
              (SELECT COUNT(*) FROM jeunes j WHERE j.gie_id=g.id) nb_membres,
              g.banque, g.montant_financement, g.date_financement
       FROM gies g WHERE 1=1 ${pg.clause} ORDER BY g.date_constitution DESC`, pg.params
    );
    gies.forEach((r) => wg.addRow(r));

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="GestPie_Rapport_${new Date().toISOString().slice(0, 10)}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  } catch (e) { next(e); }
});

module.exports = router;
