// Deterministic checks on a mutation entry. These always run, with or without an AI key,
// and are the facts the AI is given. The AI explains them; it does not replace them.

export const MUTATION_TYPES = {
  sale:         { mr: 'खरेदी', en: 'Sale' },
  gift:         { mr: 'बक्षीसपत्र', en: 'Gift deed' },
  inheritance:  { mr: 'वारस नोंद', en: 'Inheritance' },
  loan_release: { mr: 'बोजा कमी करणे', en: 'Loan charge release' },
};

export const DOCS = {
  deed:           { mr: 'नोंदणीकृत खरेदीखत', en: 'Registered sale deed' },
  gift_deed:      { mr: 'नोंदणीकृत बक्षीसपत्र', en: 'Registered gift deed' },
  index2:         { mr: 'सूची क्र. २ (Index II)', en: 'Index II' },
  satbara:        { mr: '७/१२ उतारा (चालू)', en: 'Current 7/12 extract' },
  id:             { mr: 'अर्जदाराचे ओळखपत्र', en: 'Applicant ID proof' },
  death_cert:     { mr: 'मृत्यू दाखला', en: 'Death certificate' },
  heir_affidavit: { mr: 'वारस प्रतिज्ञापत्र', en: 'Heirship affidavit' },
  heir_list:      { mr: 'सर्व वारसांची यादी व पत्ते', en: 'List and addresses of all heirs' },
  bank_noc:       { mr: 'बँकेचे बेबाकी प्रमाणपत्र (NOC)', en: 'Bank no-dues certificate (NOC)' },
  application:    { mr: 'अर्जदाराचा अर्ज', en: 'Application letter' },
};

export const REQUIRED_DOCS = {
  sale: ['deed', 'index2', 'satbara', 'id'],
  gift: ['gift_deed', 'index2', 'satbara', 'id'],
  inheritance: ['death_cert', 'heir_affidavit', 'heir_list', 'satbara', 'id'],
  loan_release: ['bank_noc', 'satbara', 'application'],
};

const tokens = (s) => String(s || '').replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);

// "विठ्ठल दे. शेलार" matches "विठ्ठल देवराम शेलार": first and last names equal,
// middle name equal or given as an initial.
export function namesMatch(a, b) {
  const x = tokens(a), y = tokens(b);
  if (!x.length || !y.length) return false;
  if (x[0] !== y[0] || x[x.length - 1] !== y[y.length - 1]) return false;
  const mx = x.slice(1, -1), my = y.slice(1, -1);
  if (!mx.length || !my.length) return true;
  return mx[0].startsWith(my[0]) || my[0].startsWith(mx[0]);
}

const findHolder = (holders, name) => holders.find((h) => namesMatch(h.name, name));

export function runChecks(app) {
  const r = app.record_712 || {};
  const t = app.txn || {};
  const holders = r.holders || [];
  const out = [];
  const add = (code, ok, severity, mr, en) => out.push({ code, ok, severity, mr, en });

  // 1. Required documents
  const missing = (REQUIRED_DOCS[app.type] || []).filter((k) => !app.documents?.[k]);
  add('documents', missing.length === 0, 'high',
    missing.length ? `कागदपत्रे अपूर्ण: ${missing.map((k) => DOCS[k].mr).join(', ')}` : 'सर्व आवश्यक कागदपत्रे मिळाली',
    missing.length ? `Missing documents: ${missing.map((k) => DOCS[k].en).join(', ')}` : 'All required documents received');

  // 2. Survey number in the document matches the 7/12
  if (t.survey_no) {
    const ok = String(t.survey_no).trim() === String(app.survey_no).trim();
    add('survey_no', ok, 'high',
      ok ? `गट क्र. ${app.survey_no} दस्त व ७/१२ मध्ये जुळतो` : `दस्तातील गट क्र. ${t.survey_no} ≠ ७/१२ वरील गट क्र. ${app.survey_no}`,
      ok ? `Survey no. ${app.survey_no} matches deed and 7/12` : `Deed survey no. ${t.survey_no} ≠ 7/12 survey no. ${app.survey_no}`);
  }

  if (app.type === 'sale' || app.type === 'gift') {
    // 3. Every transferor is a recorded holder
    const from = t.from || [];
    const notHolders = from.filter((n) => !findHolder(holders, n));
    add('transferor_is_holder', notHolders.length === 0, 'high',
      notHolders.length ? `देणार ७/१२ वर धारक नाहीत: ${notHolders.join(', ')}` : 'देणार हे ७/१२ वरील धारक आहेत',
      notHolders.length ? `Transferor not a 7/12 holder: ${notHolders.join(', ')}` : 'Transferors are recorded 7/12 holders');

    // 4. Area transferred is within the transferors' holding
    const held = from.map((n) => findHolder(holders, n)).filter(Boolean).reduce((s, h) => s + Number(h.area || 0), 0);
    if (t.area != null) {
      const ok = Number(t.area) <= held + 1e-9;
      add('area', ok, 'high',
        ok ? `हस्तांतरित क्षेत्र ${t.area} हे. देणाऱ्याच्या ${held.toFixed(2)} हे. धारणेत आहे` : `हस्तांतरित क्षेत्र ${t.area} हे. > देणाऱ्याचे क्षेत्र ${held.toFixed(2)} हे.`,
        ok ? `Area ${t.area} ha is within transferor holding of ${held.toFixed(2)} ha` : `Area ${t.area} ha exceeds transferor holding of ${held.toFixed(2)} ha`);
    }

    // 5. Co-holders who are not party to the deed
    const others = holders.filter((h) => !from.some((n) => namesMatch(h.name, n)));
    if (others.length) {
      add('co_holders', false, 'medium',
        `इतर सहधारक दस्तात पक्षकार नाहीत: ${others.map((h) => h.name).join(', ')} — नोटीस त्यांना बजावावी`,
        `Other co-holders not party to the deed: ${others.map((h) => h.name).join(', ')} — serve notice on them`);
    }

    // 6. Existing loan charge on the land
    if (r.encumbrance) {
      add('encumbrance', false, 'medium',
        `७/१२ वर बोजा आहे: ${r.encumbrance} — बोजा कायम राहील`,
        `7/12 carries a charge: ${r.encumbrance} — the charge continues`);
    }
  }

  if (app.type === 'inheritance') {
    const ok = !!findHolder(holders, t.deceased);
    add('deceased_is_holder', ok, 'high',
      ok ? `मयत ${t.deceased} हे ७/१२ वर धारक आहेत` : `मयत ${t.deceased} यांचे नाव ७/१२ वर नाही`,
      ok ? `Deceased ${t.deceased} is a recorded holder` : `Deceased ${t.deceased} is not on the 7/12`);
    const heirs = t.heirs || [];
    add('heirs_listed', heirs.length > 0, 'high',
      heirs.length ? `${heirs.length} वारस नमूद` : 'वारसांची नावे नाहीत',
      heirs.length ? `${heirs.length} heirs listed` : 'No heirs listed');
    const noDaughter = heirs.length && !heirs.some((h) => /मुलगी|daughter/i.test(h.relation || ''));
    if (noDaughter) {
      add('daughters', false, 'medium',
        'वारस यादीत मुलगी नमूद नाही — हिंदू वारसा कायदा 2005 नुसार मुलींचा समान हक्क; खात्री करा',
        'No daughter listed — daughters have equal rights (Hindu Succession Act, 2005); confirm');
    }
  }

  if (app.type === 'loan_release') {
    const ok = !!r.encumbrance && (!t.bank || r.encumbrance.includes(t.bank));
    add('charge_exists', ok, 'high',
      ok ? `७/१२ वरील बोजा (${r.encumbrance}) व NOC ची बँक जुळते` : 'NOC मधील बँकेचा बोजा ७/१२ वर दिसत नाही',
      ok ? `7/12 charge (${r.encumbrance}) matches the NOC bank` : 'The NOC bank charge is not on the 7/12');
  }

  return out;
}

export const checksSummary = (checks) => ({
  high: checks.filter((c) => !c.ok && c.severity === 'high').length,
  medium: checks.filter((c) => !c.ok && c.severity === 'medium').length,
});
