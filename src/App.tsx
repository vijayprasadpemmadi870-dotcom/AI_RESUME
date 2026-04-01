import React, { useState, useRef, useEffect } from "react";
import { Upload, FileText, CheckCircle, AlertCircle, Loader2, Sparkles, Target, Award, ListChecks, Lightbulb, LogIn, LogOut, History, User as UserIcon, Trash2, ChevronRight, Clock } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { auth, loginWithGoogle, logout, db, handleFirestoreError, OperationType } from "../firebase";
import { onAuthStateChanged, User } from "firebase/auth";
import { collection, addDoc, query, orderBy, onSnapshot, Timestamp, deleteDoc, doc, setDoc, getDoc } from "firebase/firestore";

interface AnalysisResult {
  id?: string;
  predicted_roles: { role: string; confidence: number }[];
  score: number;
  skills: string[];
  suggestions: string[];
  keywords: string[];
  createdAt?: any;
  fileName?: string;
}

interface ErrorState {
  message: string;
  details?: string;
  suggestion?: string;
}

function ResumeApp() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [manualText, setManualText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<AnalysisResult[]>([]);
  const [error, setError] = useState<ErrorState | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);

      if (currentUser) {
        // Ensure user document exists
        const userRef = doc(db, "users", currentUser.uid);
        try {
          const userDoc = await getDoc(userRef);
          if (!userDoc.exists()) {
            await setDoc(userRef, {
              uid: currentUser.uid,
              displayName: currentUser.displayName,
              email: currentUser.email,
              photoURL: currentUser.photoURL,
              createdAt: Timestamp.now()
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}`);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  // History Listener
  useEffect(() => {
    if (!user || !isAuthReady) {
      setHistory([]);
      return;
    }

    const historyRef = collection(db, "users", user.uid, "analyses");
    const q = query(historyRef, orderBy("createdAt", "desc"));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as AnalysisResult[];
      setHistory(docs);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/analyses`);
    });

    return () => unsubscribe();
  }, [user, isAuthReady]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setError(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      const validTypes = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
      if (validTypes.includes(droppedFile.type)) {
        setFile(droppedFile);
        setError(null);
      } else {
        setError({ message: "Invalid file type.", details: "Please upload a PDF or DOCX file." });
      }
    }
  };

  const analyzeResume = async () => {
    if (!file && !manualText.trim()) {
      setError({ message: "No content provided.", details: "Please upload a file or paste your resume text." });
      return;
    }

    setIsAnalyzing(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    if (file) {
      formData.append("resume", file);
    } else {
      formData.append("manualText", manualText);
    }

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw {
          message: data.error || "Failed to analyze resume.",
          details: data.details,
          suggestion: data.suggestion
        };
      }

      setResult(data);

      // Save to history if logged in
      if (user) {
        const historyRef = collection(db, "users", user.uid, "analyses");
        await addDoc(historyRef, {
          ...data,
          userId: user.uid,
          createdAt: Timestamp.now(),
          fileName: file?.name || "Pasted Text"
        });
      }
    } catch (err: any) {
      setError({
        message: err.message || "An unexpected error occurred.",
        details: err.details,
        suggestion: err.suggestion
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const deleteHistoryItem = async (id: string) => {
    if (!user || !id) return;
    try {
      await deleteDoc(doc(db, "users", user.uid, "analyses", id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/analyses/${id}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f5] text-[#1a1a1a] font-sans selection:bg-blue-100">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => {setResult(null); setShowHistory(false);}}>
            <div className="bg-blue-600 p-1.5 rounded-lg">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight">ResumeAI</h1>
          </div>
          
          <div className="flex items-center gap-4">
            {isAuthReady && (
              user ? (
                <div className="flex items-center gap-4">
                  <button 
                    onClick={() => setShowHistory(!showHistory)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all ${showHistory ? "bg-blue-50 text-blue-600" : "hover:bg-gray-50 text-gray-600"}`}
                  >
                    <History className="w-4 h-4" />
                    <span className="text-sm font-medium">History</span>
                  </button>
                  <div className="h-6 w-px bg-gray-200" />
                  <div className="flex items-center gap-3">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt={user.displayName || ""} className="w-8 h-8 rounded-full border border-gray-200" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center">
                        <UserIcon className="w-4 h-4 text-gray-400" />
                      </div>
                    )}
                    <button onClick={logout} className="text-sm text-gray-500 hover:text-gray-900 transition-colors flex items-center gap-1">
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <button 
                  onClick={loginWithGoogle}
                  className="flex items-center gap-2 bg-[#1a1a1a] text-white px-5 py-2 rounded-xl text-sm font-medium hover:bg-black transition-all shadow-sm"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In with Google
                </button>
              )
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-12">
        <AnimatePresence mode="wait">
          {showHistory ? (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="space-y-8"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-3xl font-light">Analysis History</h2>
                <button 
                  onClick={() => setShowHistory(false)}
                  className="text-sm text-blue-600 font-medium hover:underline"
                >
                  Back to Analyzer
                </button>
              </div>

              {history.length === 0 ? (
                <div className="bg-white p-12 rounded-3xl border border-dashed border-gray-300 text-center">
                  <div className="bg-gray-50 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <History className="w-8 h-8 text-gray-300" />
                  </div>
                  <h3 className="text-lg font-medium text-gray-400">No history found</h3>
                  <p className="text-sm text-gray-400 mt-1">Your analyzed resumes will appear here.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {history.map((item) => (
                    <motion.div
                      key={item.id}
                      layout
                      className="bg-white p-6 rounded-3xl border border-gray-200 shadow-sm hover:shadow-md transition-shadow group relative"
                    >
                      <button 
                        onClick={() => deleteHistoryItem(item.id!)}
                        className="absolute top-4 right-4 p-2 text-gray-300 hover:text-red-500 transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      
                      <div className="flex items-center gap-2 text-xs text-gray-400 mb-4">
                        <Clock className="w-3 h-3" />
                        <span>{item.createdAt?.toDate().toLocaleDateString()}</span>
                      </div>

                      <h4 className="text-lg font-medium text-blue-600 mb-1 truncate pr-8">
                        {item.predicted_roles?.[0]?.role || "Unknown Role"}
                      </h4>
                      <p className="text-xs text-gray-400 mb-4 truncate">{item.fileName}</p>

                      <div className="flex items-end justify-between">
                        <div className="space-y-1">
                          <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 block">ATS Score</span>
                          <span className="text-2xl font-light">{item.score}</span>
                        </div>
                        <button 
                          onClick={() => {setResult(item); setShowHistory(false);}}
                          className="bg-gray-50 p-2 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-all"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
              {/* Input Section */}
              <div className="lg:col-span-5 space-y-8">
                <section>
                  <h2 className="text-3xl font-light mb-2">Analyze your resume.</h2>
                  <p className="text-gray-500 mb-8 leading-relaxed">
                    Upload your PDF or DOCX resume to get an AI-powered analysis of your skills, role, and ATS score.
                  </p>

                  <div className="space-y-6">
                    {/* File Upload */}
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={handleDrop}
                      className={`relative group cursor-pointer border-2 border-dashed rounded-2xl p-8 transition-all duration-200 ${
                        file ? "border-blue-500 bg-blue-50/30" : "border-gray-300 hover:border-gray-400 bg-white"
                      }`}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileChange}
                        accept=".pdf,.docx"
                        className="hidden"
                      />
                      <div className="flex flex-col items-center text-center">
                        <div className={`p-3 rounded-full mb-4 transition-colors ${file ? "bg-blue-100 text-blue-600" : "bg-gray-100 text-gray-400 group-hover:text-gray-500"}`}>
                          <Upload className="w-6 h-6" />
                        </div>
                        {file ? (
                          <div>
                            <p className="font-medium text-blue-600">{file.name}</p>
                            <p className="text-xs text-blue-400 mt-1">{(file.size / 1024).toFixed(1)} KB</p>
                          </div>
                        ) : (
                          <>
                            <p className="font-medium">Click or drag to upload</p>
                            <p className="text-sm text-gray-400 mt-1">PDF or DOCX (max 5MB)</p>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="relative">
                      <div className="absolute inset-0 flex items-center">
                        <span className="w-full border-t border-gray-200"></span>
                      </div>
                      <div className="relative flex justify-center text-xs uppercase">
                        <span className="bg-[#f5f5f5] px-2 text-gray-400">Or paste text</span>
                      </div>
                    </div>

                    {/* Text Area */}
                    <textarea
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      placeholder="Paste your resume content here..."
                      className="w-full h-48 p-4 bg-white border border-gray-200 rounded-2xl focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all outline-none resize-none text-sm leading-relaxed"
                    />

                    {error && (
                      <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex flex-col gap-2 text-red-600 bg-red-50 p-4 rounded-2xl text-sm border border-red-100"
                      >
                        <div className="flex items-center gap-2 font-medium">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{error.message}</span>
                        </div>
                        {error.details && (
                          <p className="text-red-500/80 ml-6">{error.details}</p>
                        )}
                        {error.suggestion && (
                          <div className="mt-2 ml-6 p-2 bg-white/50 rounded-lg border border-red-100/50 flex items-start gap-2 italic text-red-700/70">
                            <Lightbulb className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                            <span>Tip: {error.suggestion}</span>
                          </div>
                        )}
                      </motion.div>
                    )}

                    <button
                      onClick={analyzeResume}
                      disabled={isAnalyzing}
                      className="w-full bg-[#1a1a1a] text-white py-4 rounded-2xl font-medium hover:bg-black disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-lg shadow-black/5"
                    >
                      {isAnalyzing ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Analyzing...
                        </>
                      ) : (
                        <>
                          Analyze Resume
                        </>
                      )}
                    </button>
                    
                    {!user && isAuthReady && (
                      <p className="text-xs text-center text-gray-400">
                        Sign in to save your analysis history.
                      </p>
                    )}
                  </div>
                </section>
              </div>

              {/* Results Section */}
              <div className="lg:col-span-7">
                <AnimatePresence mode="wait">
                  {isAnalyzing ? (
                    <motion.div
                      key="loading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="h-full min-h-[400px] flex flex-col items-center justify-center text-center p-12 bg-white rounded-3xl border border-gray-200"
                    >
                      <div className="relative w-20 h-20 mb-6">
                        <motion.div
                          animate={{ rotate: 360 }}
                          transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                          className="absolute inset-0 border-4 border-blue-100 border-t-blue-600 rounded-full"
                        />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Sparkles className="w-8 h-8 text-blue-600" />
                        </div>
                      </div>
                      <h3 className="text-xl font-medium mb-2">AI is reading your resume</h3>
                      <p className="text-gray-400 max-w-xs">Extracting skills, predicting roles, and calculating your ATS score...</p>
                    </motion.div>
                  ) : result ? (
                    <motion.div
                      key="result"
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="space-y-6"
                    >
                      {/* Score Card */}
                      <div className="bg-white p-8 rounded-3xl border border-gray-200 shadow-sm">
                        <div className="flex items-start justify-between mb-8">
                          <div>
                            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1 block">Predicted Roles</span>
                            <div className="space-y-4">
                              {result.predicted_roles.map((item, i) => (
                                <div key={i} className={i === 0 ? "" : "opacity-60 border-t border-gray-100 pt-3"}>
                                  <h3 className={`${i === 0 ? "text-3xl" : "text-xl"} font-light text-blue-600`}>{item.role}</h3>
                                  <div className="flex items-center gap-1.5 mt-1 text-sm text-gray-400">
                                    <Target className="w-4 h-4" />
                                    <span>{Math.round(item.confidence * 100)}% confidence</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="text-right">
                            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1 block">ATS Score</span>
                            <div className="flex items-baseline gap-1">
                              <span className="text-5xl font-light">{result.score}</span>
                              <span className="text-gray-400">/100</span>
                            </div>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${result.score}%` }}
                            transition={{ duration: 1, ease: "easeOut" }}
                            className={`h-full ${result.score > 80 ? "bg-green-500" : result.score > 60 ? "bg-blue-500" : "bg-orange-500"}`}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Skills */}
                        <div className="bg-white p-6 rounded-3xl border border-gray-200 shadow-sm">
                          <div className="flex items-center gap-2 mb-4">
                            <Award className="w-5 h-5 text-blue-600" />
                            <h4 className="font-medium">Detected Skills</h4>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {result.skills.map((skill, i) => (
                              <span key={i} className="px-3 py-1 bg-gray-50 border border-gray-100 rounded-lg text-xs font-medium text-gray-600">
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Keywords */}
                        <div className="bg-white p-6 rounded-3xl border border-gray-200 shadow-sm">
                          <div className="flex items-center gap-2 mb-4">
                            <ListChecks className="w-5 h-5 text-blue-600" />
                            <h4 className="font-medium">Keywords Found</h4>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {result.keywords.map((kw, i) => (
                              <span key={i} className="px-3 py-1 bg-blue-50 border border-blue-100 rounded-lg text-xs font-medium text-blue-600">
                                {kw}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Suggestions */}
                      <div className="bg-white p-8 rounded-3xl border border-gray-200 shadow-sm">
                        <div className="flex items-center gap-2 mb-6">
                          <Lightbulb className="w-5 h-5 text-orange-500" />
                          <h4 className="font-medium">Improvement Suggestions</h4>
                        </div>
                        <ul className="space-y-4">
                          {result.suggestions.map((suggestion, i) => (
                            <li key={i} className="flex items-start gap-3 text-sm text-gray-600 leading-relaxed">
                              <div className="mt-1.5 w-1.5 h-1.5 rounded-full bg-orange-400 shrink-0" />
                              {suggestion}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </motion.div>
                  ) : (
                    <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-center p-12 bg-white/50 border border-dashed border-gray-300 rounded-3xl">
                      <div className="p-4 bg-gray-100 rounded-2xl mb-4">
                        <FileText className="w-8 h-8 text-gray-400" />
                      </div>
                      <h3 className="text-lg font-medium text-gray-400">No analysis yet</h3>
                      <p className="text-sm text-gray-400 max-w-xs mt-2">Upload your resume on the left to see the AI analysis results here.</p>
                    </div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto px-6 py-12 border-t border-gray-200">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <p className="text-sm text-gray-400">© 2026 ResumeAI. Built for professional growth.</p>
          <div className="flex items-center gap-8">
            <a href="#" className="text-sm text-gray-400 hover:text-gray-600 transition-colors">Privacy</a>
            <a href="#" className="text-sm text-gray-400 hover:text-gray-600 transition-colors">Terms</a>
            <a href="#" className="text-sm text-gray-400 hover:text-gray-600 transition-colors">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ResumeApp />
  );
}
