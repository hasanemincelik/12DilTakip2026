import React, { useState, useEffect, useMemo } from "react";
import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
} from "firebase/firestore";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";

const firebaseConfig = {
  apiKey: "AIzaSyDke8XUY9JCgue1Z8404_eMbha_yLrNBFo",
  authDomain: "diltakip2026.firebaseapp.com",
  projectId: "diltakip2026",
  storageBucket: "diltakip2026.firebasestorage.app",
  messagingSenderId: "947568815279",
  appId: "1:947568815279:web:c3ff18282c774f643fb85a",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(app);

const TEACHER_PASS = "ogretmen";
const SCHOOL_META = {
  school: "Çankırı Lisesi",
  year: "2026/2027",
  classroom: "12 Dil",
  teacher: "Hasan Emin Çelik",
};

const EXAM_TYPES = {
  YDT: { label: "YDT", questions: 80 },
  MINI_YDT: { label: "Mini YDT", questions: 50 },
  TYT: { label: "TYT", questions: 120 },
};

const INITIAL_STUDENTS = [
  "Zeynep Nihal Havan",
  "Merve Ortatepe",
  "Kadriye Eda Yamak",
  "Ceylin Ela Balcı",
  "Azra Arslan",
  "Nazlı Keklikçi",
  "Zeynep Ecrin Kıvrak",
  "Zehra Çolak",
  "Zeynep Naz Toprak",
  "Elif Pınar",
  "Fatıma Akbaş",
].map((name, idx) => ({
  id: `stu-${idx + 1}`,
  name,
  pin: String(1001 + idx),
}));

function calcNet(correct, wrong) {
  return Number((correct - wrong / 4).toFixed(2));
}

function calcPercent(net, totalQuestions) {
  if (!totalQuestions) return 0;
  return Number(Math.max(0, (net / totalQuestions) * 100).toFixed(1));
}

export default function App() {
  const [session, setSession] = useState(null); // { role: 'teacher' } | { role: 'student', studentId }
  const [students, setStudents] = useState([]);
  const [exams, setExams] = useState([]);
  const [dbStatus, setDbStatus] = useState("Bağlanıyor...");

  // Giriş formu
  const [loginRole, setLoginRole] = useState("student");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState("");

  // Öğretmen sekmeleri
  const [activeTab, setActiveTab] = useState("results"); // 'results' | 'students'
  const [metricMode, setMetricMode] = useState("percent"); // 'percent' | 'net'
  const [filterStudentId, setFilterStudentId] = useState("ALL");

  // Deneme ekleme modalı
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [examForm, setExamForm] = useState({
    studentId: "",
    title: "",
    type: "YDT",
    date: new Date().toISOString().slice(0, 10),
    correct: "",
    wrong: "",
    blank: "",
  });

  // Öğrenci şifre değiştirme modalı (öğrenci paneli)
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPin: "", newPin: "", confirmPin: "" });
  const [pwMsg, setPwMsg] = useState("");

  // Firestore canlı dinleme + ilk öğrenci tohumlama
  useEffect(() => {
    let unsubStudents = () => {};
    let unsubExams = () => {};

    async function init() {
      try {
        const snap = await getDocs(collection(db, "students"));
        if (snap.empty) {
          const batch = writeBatch(db);
          INITIAL_STUDENTS.forEach((stu) => {
            batch.set(doc(db, "students", stu.id), stu);
          });
          await batch.commit();
        }

        unsubStudents = onSnapshot(
          collection(db, "students"),
          (snapshot) => {
            const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
            list.sort((a, b) => a.id.localeCompare(b.id, "tr", { numeric: true }));
            setStudents(list);
            setDbStatus("Senkronize");
          },
          () => setDbStatus("Bağlantı hatası")
        );

        unsubExams = onSnapshot(
          collection(db, "exams"),
          (snapshot) => {
            const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
            list.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
            setExams(list);
          },
          () => setDbStatus("Bağlantı hatası")
        );
      } catch {
        setDbStatus("Kurallar/Ağ kontrolü gerekli");
      }
    }

    init();
    return () => {
      unsubStudents();
      unsubExams();
    };
  }, []);

  useEffect(() => {
    if (students.length > 0 && !selectedStudentId) {
      setSelectedStudentId(students[0].id);
    }
    if (students.length > 0 && !examForm.studentId) {
      setExamForm((prev) => ({ ...prev, studentId: students[0].id }));
    }
  }, [students, selectedStudentId, examForm.studentId]);

  const currentStudent = useMemo(
    () => students.find((s) => s.id === session?.studentId) || null,
    [students, session]
  );

  function handleLogin(e) {
    e.preventDefault();
    setLoginError("");

    if (loginRole === "teacher") {
      if (passwordInput === TEACHER_PASS) {
        setSession({ role: "teacher" });
        setPasswordInput("");
      } else {
        setLoginError("Öğretmen şifresi hatalı.");
      }
      return;
    }

    const stu = students.find((s) => s.id === selectedStudentId);
    if (!stu) {
      setLoginError("Öğrenci bulunamadı.");
      return;
    }
    if (passwordInput.trim() === String(stu.pin)) {
      setSession({ role: "student", studentId: stu.id });
      setPasswordInput("");
    } else {
      setLoginError("Şifre hatalı.");
    }
  }

  function handleExamFieldChange(field, rawValue) {
    const total = EXAM_TYPES[examForm.type]?.questions || 80;
    const val = rawValue === "" ? "" : Math.max(0, Math.min(total, Number(rawValue)));

    let correct = field === "correct" ? val : examForm.correct;
    let wrong = field === "wrong" ? val : examForm.wrong;
    let blank = field === "blank" ? val : examForm.blank;

    const filled = [
      ["correct", correct],
      ["wrong", wrong],
      ["blank", blank],
    ].filter(([, v]) => v !== "");

    if (filled.length >= 2) {
      const sumTwo = filled.slice(0, 2).reduce((acc, [, v]) => acc + Number(v), 0);
      const missingKey = ["correct", "wrong", "blank"].find((k) =>
        field === "correct"
          ? k === "blank"
          : field === "wrong"
          ? k === "blank"
          : k === "wrong"
      );
      const remaining = Math.max(0, total - sumTwo);
      if (field === "correct" && wrong !== "") blank = remaining;
      else if (field === "wrong" && correct !== "") blank = remaining;
      else if (field === "blank" && correct !== "") wrong = remaining;
      else if (missingKey === "blank") blank = remaining;
    }

    setExamForm((prev) => ({
      ...prev,
      [field]: val,
      correct,
      wrong,
      blank,
    }));
  }

  async function handleSaveExam(e) {
    e.preventDefault();
    const spec = EXAM_TYPES[examForm.type] || EXAM_TYPES.YDT;
    const correct = Number(examForm.correct || 0);
    const wrong = Number(examForm.wrong || 0);
    const blank =
      examForm.blank === ""
        ? Math.max(0, spec.questions - correct - wrong)
        : Number(examForm.blank);

    const net = calcNet(correct, wrong);
    const percent = calcPercent(net, spec.questions);
    const id = `exam-${Date.now()}`;

    await setDoc(doc(db, "exams", id), {
      studentId: examForm.studentId,
      title: examForm.title.trim() || `${spec.label} Denemesi`,
      type: examForm.type,
      questions: spec.questions,
      date: examForm.date,
      correct,
      wrong,
      blank,
      net,
      percent,
      createdAt: Date.now(),
    });

    setExamModalOpen(false);
    setExamForm((prev) => ({
      ...prev,
      title: "",
      correct: "",
      wrong: "",
      blank: "",
    }));
  }

  async function handleDeleteExam(examId) {
    await deleteDoc(doc(db, "exams", examId));
  }

  async function handleResetAllExams() {
    if (!window.confirm("Tüm deneme sonuçları silinsin mi?")) return;
    const batch = writeBatch(db);
    exams.forEach((ex) => batch.delete(doc(db, "exams", ex.id)));
    await batch.commit();
  }

  async function handleTeacherPinUpdate(studentId, newPin) {
    const trimmed = newPin.trim();
    if (trimmed.length < 4) return;
    await setDoc(doc(db, "students", studentId), { pin: trimmed }, { merge: true });
  }

  async function handleStudentPinChange(e) {
    e.preventDefault();
    setPwMsg("");
    if (!currentStudent) return;
    if (pwForm.currentPin.trim() !== String(currentStudent.pin)) {
      setPwMsg("Mevcut şifreniz hatalı.");
      return;
    }
    if (pwForm.newPin.trim().length < 4) {
      setPwMsg("Yeni şifre en az 4 karakter olmalıdır.");
      return;
    }
    if (pwForm.newPin !== pwForm.confirmPin) {
      setPwMsg("Yeni şifreler eşleşmiyor.");
      return;
    }
    await setDoc(
      doc(db, "students", currentStudent.id),
      { pin: pwForm.newPin.trim() },
      { merge: true }
    );
    setPwModalOpen(false);
    setPwForm({ currentPin: "", newPin: "", confirmPin: "" });
  }

  const visibleExams = useMemo(() => {
    if (session?.role === "student") {
      return exams.filter((ex) => ex.studentId === session.studentId);
    }
    if (filterStudentId === "ALL") return exams;
    return exams.filter((ex) => ex.studentId === filterStudentId);
  }, [exams, session, filterStudentId]);

  const chartData = useMemo(() => {
    const groups = {
      YDT: { name: "YDT (80)", values: [] },
      MINI_YDT: { name: "Mini YDT (50)", values: [] },
      TYT: { name: "TYT (120)", values: [] },
    };

    visibleExams.forEach((ex) => {
      if (!groups[ex.type]) return;
      const val =
        metricMode === "percent"
          ? calcPercent(ex.net, ex.questions)
          : Number(ex.net);
      groups[ex.type].values.push(val);
    });

    return Object.values(groups).map((g) => ({
      name: g.name,
      ortalama:
        g.values.length > 0
          ? Number(
              (g.values.reduce((a, b) => a + b, 0) / g.values.length).toFixed(1)
            )
          : 0,
      denemeSayisi: g.values.length,
    }));
  }, [visibleExams, metricMode]);

  if (!session) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
          <div>
            <p className="text-xs uppercase tracking-wider text-sky-400">
              {SCHOOL_META.school} • {SCHOOL_META.year} • {SCHOOL_META.classroom}
            </p>
            <h1 className="text-2xl font-bold mt-1">Deneme Takip Sistemi</h1>
            <p className="text-sm text-slate-400 mt-1">
              Öğretmen: {SCHOOL_META.teacher} • Durum: {dbStatus}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setLoginRole("student");
                setLoginError("");
              }}
              className={`py-2 rounded-lg text-sm font-medium ${
                loginRole === "student" ? "bg-sky-600 text-white" : "text-slate-300"
              }`}
            >
              Öğrenci Girişi
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginRole("teacher");
                setLoginError("");
              }}
              className={`py-2 rounded-lg text-sm font-medium ${
                loginRole === "teacher" ? "bg-sky-600 text-white" : "text-slate-300"
              }`}
            >
              Öğretmen Girişi
            </button>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            {loginRole === "student" && (
              <div>
                <label className="block text-sm text-slate-300 mb-1">Öğrenci</label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm"
                >
                  {students.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm text-slate-300 mb-1">Şifre</label>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={loginRole === "teacher" ? "Öğretmen şifresi" : "Öğrenci PIN kodu"}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm"
                required
              />
            </div>

            {loginError && <p className="text-sm text-rose-400">{loginError}</p>}

            <button
              type="submit"
              className="w-full bg-sky-600 hover:bg-sky-500 text-white font-medium py-2.5 rounded-xl"
            >
              Giriş Yap
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div>
            <p className="text-xs text-sky-400">
              {SCHOOL_META.school} • {SCHOOL_META.year} • {SCHOOL_META.classroom} ({dbStatus})
            </p>
            <h1 className="text-xl font-bold">
              {session.role === "teacher"
                ? `Öğretmen Paneli — ${SCHOOL_META.teacher}`
                : `Öğrenci Paneli — ${currentStudent?.name || ""}`}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {session.role === "teacher" && (
              <button
                onClick={() => setExamModalOpen(true)}
                className="bg-emerald-600 hover:bg-emerald-500 px-4 py-2 rounded-xl text-sm font-medium"
              >
                + Deneme Ekle
              </button>
            )}
            {session.role === "student" && (
              <button
                onClick={() => setPwModalOpen(true)}
                className="bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-xl text-sm font-medium"
              >
                Şifre Değiştir
              </button>
            )}
            <button
              onClick={() => setSession(null)}
              className="bg-rose-600/90 hover:bg-rose-600 px-4 py-2 rounded-xl text-sm font-medium"
            >
              Çıkış
            </button>
          </div>
        </header>

        {session.role === "teacher" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab("results")}
                className={`px-4 py-2 rounded-xl text-sm font-medium ${
                  activeTab === "results" ? "bg-sky-600" : "bg-slate-900 border border-slate-800"
                }`}
              >
                Sonuçlar & Analiz
              </button>
              <button
                onClick={() => setActiveTab("students")}
                className={`px-4 py-2 rounded-xl text-sm font-medium ${
                  activeTab === "students" ? "bg-sky-600" : "bg-slate-900 border border-slate-800"
                }`}
              >
                Öğrenci Yönetimi ({students.length})
              </button>
            </div>

            {activeTab === "results" && (
              <div className="flex items-center gap-2">
                <select
                  value={filterStudentId}
                  onChange={(e) => setFilterStudentId(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm"
                >
                  <option value="ALL">Tüm Öğrenciler</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleResetAllExams}
                  className="bg-slate-900 hover:bg-rose-950 border border-slate-800 text-rose-300 px-3 py-2 rounded-xl text-sm"
                >
                  Tümünü Sıfırla
                </button>
              </div>
            )}
          </div>
        )}

        {(session.role === "student" || activeTab === "results") && (
          <>
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">YDT, Mini YDT ve TYT Karşılaştırma Grafiği</h2>
                <div className="flex gap-1 bg-slate-800 p-1 rounded-xl text-xs">
                  <button
                    onClick={() => setMetricMode("percent")}
                    className={`px-3 py-1.5 rounded-lg ${
                      metricMode === "percent" ? "bg-sky-600" : "text-slate-300"
                    }`}
                  >
                    Başarı (%)
                  </button>
                  <button
                    onClick={() => setMetricMode("net")}
                    className={`px-3 py-1.5 rounded-lg ${
                      metricMode === "net" ? "bg-sky-600" : "text-slate-300"
                    }`}
                  >
                    Net
                  </button>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" stroke="#94a3b8" />
                    <YAxis stroke="#94a3b8" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0f172a",
                        borderColor: "#334155",
                        borderRadius: "12px",
                      }}
                    />
                    <Legend />
                    <Bar
                      dataKey="ortalama"
                      name={metricMode === "percent" ? "Ortalama Başarı (%)" : "Ortalama Net"}
                      fill="#0ea5e9"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-800/70 text-slate-300">
                  <tr>
                    {session.role === "teacher" && <th className="p-3">Öğrenci</th>}
                    <th className="p-3">Deneme</th>
                    <th className="p-3">Tür</th>
                    <th className="p-3">Tarih</th>
                    <th className="p-3">D</th>
                    <th className="p-3">Y</th>
                    <th className="p
