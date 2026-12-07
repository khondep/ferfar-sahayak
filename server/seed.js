// Demo data: one Talathi saja in Shahapur taluka, Thane district. Dates are relative to today
// so the overview always shows overdue, due-soon and ready-to-forward cases.
// All people and records are fictional.

import { db, insertApp, addHistory, hashPassword, resetAll, transaction } from './db.js';
import { isoDay } from './workflow.js';

const ago = (n, hour = 11) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); d.setUTCHours(hour - 5, 30, 0, 0); return d; };
const day = (n) => isoDay(ago(n));
const at = (n, h) => ago(n, h).toISOString();

const T = { name: 'सुनील जाधव (तलाठी)', role: 'talathi' };
const M = { name: 'प्रिया देशमुख (मंडळ अधिकारी)', role: 'mandal' };
const SYS = { name: 'ई-फेरफार (दुय्यम निबंधक)', role: null };

const docs = (...keys) => Object.fromEntries(keys.map((k) => [k, true]));

const APPS = [
  {
    entry_no: 'FF-1201', type: 'sale', village: 'कसारा', survey_no: '45/2', applicant: 'सुरेश महादेव भोईर', phone: '9822000001',
    received: 3, stage: 'scrutiny',
    record_712: { holders: [{ name: 'रामचंद्र गणपत पाटील', area: 0.8 }], total_area: 0.8, encumbrance: null },
    txn: { from: ['रामचंद्र ग. पाटील'], to: ['सुरेश महादेव भोईर'], area: 0.4, survey_no: '45/2', doc_no: 'शहापूर-2318/2026', doc_date: 4, consideration: '₹6,40,000' },
    documents: docs('deed', 'index2', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1202', type: 'sale', village: 'खर्डी', survey_no: '112', applicant: 'अमोल शांताराम गायकवाड', phone: '9822000002',
    received: 12, stage: 'scrutiny',
    record_712: { holders: [{ name: 'विठ्ठल देवराम शेलार', area: 0.6 }, { name: 'सखुबाई विठ्ठल शेलार', area: 0.6 }], total_area: 1.2, encumbrance: 'ठाणे जिल्हा मध्यवर्ती सहकारी बँक पीक कर्ज ₹1,50,000' },
    txn: { from: ['विठ्ठल दे. शेलार'], to: ['अमोल शांताराम गायकवाड'], area: 0.5, survey_no: '112', doc_no: 'शहापूर-2201/2026', doc_date: 13, consideration: '₹7,00,000' },
    documents: docs('deed', 'index2', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1203', type: 'inheritance', village: 'वाशिंद', survey_no: '78/1', applicant: 'संतोष काशिनाथ घरत', phone: '9822000003',
    received: 26, stage: 'scrutiny',
    record_712: { holders: [{ name: 'काशिनाथ बाळू घरत', area: 1.1 }], total_area: 1.1, encumbrance: null },
    txn: { deceased: 'काशिनाथ बाळू घरत', death_date: '2026-08-14', heirs: [
      { name: 'संतोष काशिनाथ घरत', relation: 'मुलगा' }, { name: 'सुनंदा काशिनाथ घरत', relation: 'पत्नी' }, { name: 'मनीषा काशिनाथ घरत', relation: 'मुलगी' }] },
    documents: docs('heir_affidavit', 'heir_list', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1204', type: 'sale', village: 'कसारा', survey_no: '19', applicant: 'नितीन दत्तात्रय पवार', phone: '9822000004',
    received: 8, stage: 'scrutiny',
    record_712: { holders: [{ name: 'गणेश हरी मोरे', area: 0.8 }], total_area: 0.8, encumbrance: null },
    txn: { from: ['गणेश हरी मोरे'], to: ['नितीन दत्तात्रय पवार'], area: 1.2, survey_no: '19', doc_no: 'शहापूर-2290/2026', doc_date: 9, consideration: '₹12,00,000' },
    documents: docs('deed', 'index2', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1205', type: 'loan_release', village: 'आसनगाव', survey_no: '203/4', applicant: 'बाळाराम तुकाराम जाधव', phone: '9822000005',
    received: 19, stage: 'notice', notice: 17,
    record_712: { holders: [{ name: 'बाळाराम तुकाराम जाधव', area: 0.95 }], total_area: 0.95, encumbrance: 'बँक ऑफ महाराष्ट्र शाखा आसनगाव कर्ज ₹2,00,000' },
    txn: { bank: 'बँक ऑफ महाराष्ट्र', loan_amount: '₹2,00,000', noc_no: 'BOM/ASN/2026/118', survey_no: '203/4' },
    documents: docs('bank_noc', 'satbara', 'application'),
  },
  {
    entry_no: 'FF-1206', type: 'inheritance', village: 'शेणवे', survey_no: '61', applicant: 'प्रकाश लक्ष्मण वाघ', phone: '9822000006',
    received: 20, stage: 'notice', notice: 16,
    record_712: { holders: [{ name: 'लक्ष्मण गोविंद वाघ', area: 1.6 }], total_area: 1.6, encumbrance: null },
    txn: { deceased: 'लक्ष्मण गोविंद वाघ', death_date: '2026-07-02', heirs: [{ name: 'प्रकाश लक्ष्मण वाघ', relation: 'मुलगा' }, { name: 'दिलीप लक्ष्मण वाघ', relation: 'मुलगा' }] },
    documents: docs('death_cert', 'heir_affidavit', 'heir_list', 'satbara', 'id'),
    objections: [{ by: 'सविता रमेश ठाकरे (माहेरचे नाव सविता लक्ष्मण वाघ)', text: 'मी मयत लक्ष्मण वाघ यांची विवाहित मुलगी आहे. वारस यादीत माझे नाव जाणूनबुजून वगळले आहे. मला समान हिस्सा मिळावा.', date: 9 }],
  },
  {
    entry_no: 'FF-1207', type: 'gift', village: 'डोळखांब', survey_no: '7/3', applicant: 'रेखा सदाशिव भगत', phone: '9822000007',
    received: 9, stage: 'notice', notice: 6,
    record_712: { holders: [{ name: 'सदाशिव नामदेव भगत', area: 0.5 }], total_area: 0.5, encumbrance: null },
    txn: { from: ['सदाशिव नामदेव भगत'], to: ['रेखा सदाशिव भगत'], area: 0.5, survey_no: '7/3', doc_no: 'शहापूर-2342/2026', doc_date: 10 },
    documents: docs('gift_deed', 'index2', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1208', type: 'sale', village: 'खर्डी', survey_no: '88/1', applicant: 'योगेश प्रभाकर कदम', phone: '9822000008',
    received: 22, stage: 'certification', notice: 18,
    record_712: { holders: [{ name: 'हरिश्चंद्र बाबू शिंदे', area: 0.7 }], total_area: 0.7, encumbrance: null },
    txn: { from: ['हरिश्चंद्र बाबू शिंदे'], to: ['योगेश प्रभाकर कदम'], area: 0.7, survey_no: '88/1', doc_no: 'शहापूर-2150/2026', doc_date: 23, consideration: '₹9,10,000' },
    documents: docs('deed', 'index2', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1209', type: 'inheritance', village: 'कसारा', survey_no: '132', applicant: 'जयश्री अनंत पाटील', phone: '9822000009',
    received: 33, stage: 'certification', notice: 27,
    record_712: { holders: [{ name: 'अनंत रघुनाथ पाटील', area: 0.9 }], total_area: 0.9, encumbrance: null },
    txn: { deceased: 'अनंत रघुनाथ पाटील', death_date: '2026-06-20', heirs: [{ name: 'जयश्री अनंत पाटील', relation: 'पत्नी' }, { name: 'ऋतुजा अनंत पाटील', relation: 'मुलगी' }] },
    documents: docs('death_cert', 'heir_affidavit', 'heir_list', 'satbara', 'id'),
    objections: [{ by: 'ऋतुजा अनंत पाटील', text: 'माझे नाव वारस यादीत "ऋतुजा" ऐवजी "रुतुजा" असे लिहिले आहे, ते दुरुस्त करावे. नोंदीला माझी हरकत नाही.', date: 20 }],
  },
  {
    entry_no: 'FF-1210', type: 'sale', village: 'आसनगाव', survey_no: '150/2', applicant: 'महेश रामदास कुंभार', phone: '9822000010',
    received: 14, stage: 'returned',
    record_712: { holders: [{ name: 'दगडू सोमा कातकरी', area: 0.3 }], total_area: 0.3, encumbrance: null },
    txn: { from: ['दगडू सोमा कातकरी'], to: ['महेश रामदास कुंभार'], area: 0.3, survey_no: '150/2', doc_no: 'शहापूर-2260/2026', doc_date: 15, consideration: '₹3,00,000' },
    documents: docs('deed', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1211', type: 'sale', village: 'वाशिंद', survey_no: '24', applicant: 'किरण भास्कर सावंत', phone: '9822000011',
    received: 31, stage: 'certified', notice: 26, decided: 9,
    record_712: { holders: [{ name: 'शंकर विष्णू जोशी', area: 0.45 }], total_area: 0.45, encumbrance: null },
    txn: { from: ['शंकर विष्णू जोशी'], to: ['किरण भास्कर सावंत'], area: 0.45, survey_no: '24', doc_no: 'शहापूर-2011/2026', doc_date: 32, consideration: '₹5,50,000' },
    documents: docs('deed', 'index2', 'satbara', 'id'),
  },
  {
    entry_no: 'FF-1212', type: 'sale', village: 'शेणवे', survey_no: '90', applicant: 'राहुल विलास म्हात्रे', phone: '9822000012',
    received: 25, stage: 'rejected', decided: 21,
    record_712: { holders: [{ name: 'तुळशीराम काळू पाटील', area: 1.0 }], total_area: 1.0, encumbrance: null },
    txn: { from: ['विजय तुळशीराम पाटील'], to: ['राहुल विलास म्हात्रे'], area: 0.5, survey_no: '90', doc_no: 'शहापूर-2099/2026', doc_date: 26, consideration: '₹4,00,000' },
    documents: docs('deed', 'index2', 'satbara', 'id'),
  },
];

function seedHistory(id, s) {
  addHistory({ app_id: id, at: at(s.received, 10), actor: s.type === 'inheritance' || s.type === 'loan_release' ? s.applicant : SYS.name, kind: 'create',
    to_stage: 'scrutiny', note: s.type === 'inheritance' || s.type === 'loan_release' ? 'आपले सरकार / तलाठी कार्यालयात अर्ज प्राप्त' : 'दस्त नोंदणीनंतर ई-फेरफारद्वारे नोंद आपोआप प्राप्त' });

  if (s.stage === 'returned') {
    addHistory({ app_id: id, at: at(s.received - 2, 15), actor: T.name, role: 'talathi', kind: 'action', action: 'return_applicant', from_stage: 'scrutiny', to_stage: 'returned',
      note: 'सूची क्र. २ (Index II) ची प्रत जोडलेली नाही. अर्जदाराला फोनवर कळवले.', ai: { suggestion: 'return_applicant', source: 'rules' } });
  }
  if (s.notice != null) {
    addHistory({ app_id: id, at: at(s.notice, 12), actor: T.name, role: 'talathi', kind: 'action', action: 'issue_notice', from_stage: 'scrutiny', to_stage: 'notice',
      note: 'नमुना ९ नोटीस चावडीवर लावली व हितसंबंधितांना बजावली.', ai: { suggestion: 'issue_notice', source: 'rules' } });
  }
  for (const o of s.objections || []) {
    addHistory({ app_id: id, at: at(o.date, 14), actor: T.name, role: 'talathi', kind: 'objection', note: `${o.by}: ${o.text}` });
  }
  if (['certification', 'certified'].includes(s.stage)) {
    addHistory({ app_id: id, at: at(s.notice - 15, 11), actor: T.name, role: 'talathi', kind: 'action', action: 'forward', from_stage: 'notice', to_stage: 'certification',
      note: '१५ दिवसांचा हरकत कालावधी पूर्ण. प्रमाणनासाठी सादर.' });
  }
  if (s.stage === 'certified') {
    addHistory({ app_id: id, at: at(s.decided, 16), actor: M.name, role: 'mandal', kind: 'action', action: 'certify', from_stage: 'certification', to_stage: 'certified',
      note: 'हरकत नाही. नोंद कलम 150(6) अन्वये प्रमाणित. ७/१२ अद्ययावत.', ai: { suggestion: 'certify', source: 'rules' } });
  }
  if (s.stage === 'rejected') {
    addHistory({ app_id: id, at: at(s.decided, 13), actor: T.name, role: 'talathi', kind: 'action', action: 'reject', from_stage: 'scrutiny', to_stage: 'rejected',
      note: 'विक्रेता विजय तुळशीराम पाटील यांचे नाव ७/१२ वर नाही; खातेदार तुळशीराम काळू पाटील हयात असून दस्तात पक्षकार नाहीत.', ai: { suggestion: 'reject', source: 'rules' } });
  }
}

export function seed() {
  transaction(() => {
    resetAll();
    const users = [
      ['talathi', process.env.TALATHI_PASSWORD || 'talathi@123', 'सुनील जाधव', 'talathi', 'तलाठी, सजा कसारा, ता. शहापूर, जि. ठाणे'],
      ['mandal', process.env.MANDAL_PASSWORD || 'mandal@123', 'प्रिया देशमुख', 'mandal', 'मंडळ अधिकारी, मंडळ कसारा, ता. शहापूर'],
    ];
    for (const [u, p, n, r, o] of users) {
      if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(u)) db.prepare('INSERT INTO users (username, pass_hash, name, role, office) VALUES (?, ?, ?, ?, ?)').run(u, hashPassword(p), n, r, o);
    }
    for (const s of APPS) {
      const id = insertApp({
        ...s, received_on: day(s.received), notice_date: s.notice != null ? day(s.notice) : null,
        decided_on: s.decided != null ? day(s.decided) : null,
        txn: { ...s.txn, doc_date: s.txn.doc_date != null ? day(s.txn.doc_date) : undefined },
        objections: (s.objections || []).map((o) => ({ ...o, date: day(o.date) })),
      });
      seedHistory(id, s);
    }
  });
}
