/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, loginWithGoogle, logout } from './lib/firebase';
import { AuthStatus, ViewMode, SelfIntroduction as SelfIntroType } from './types';
import { LogIn, LogOut, FileText, Plus, BrainCircuit, Mic, Save, Trash2, ArrowLeft, Loader2, Edit2, Search, Copy, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, where, orderBy, onSnapshot, addDoc, updateDoc, deleteDoc, doc, getDocFromServer, Timestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, getServerTimestamp } from './lib/firebase';
import { analyzeSelfIntroduction, generateDraft, mockInterview } from './services/gemini';
import Markdown from 'react-markdown';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [essays, setEssays] = useState<SelfIntroType[]>([]);
  const [selectedEssay, setSelectedEssay] = useState<SelfIntroType | null>(null);
  const [loading, setLoading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [aiResult, setAiResult] = useState<string>('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'editor' | 'ai'>('editor');
  const [toast, setToast] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const showToast = (type: 'error' | 'success' | 'info', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500); // 3.5초 뒤 사라짐
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(aiResult);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
      showToast('success', '결과가 클립보드에 복사되었습니다! 📋');
    } catch (err) {
      showToast('error', '복사에 실패했습니다.');
    }
  };

  useEffect(() => {
    let sessionTimeout: NodeJS.Timeout;

    const testConnection = async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    };
    testConnection();

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      if (sessionTimeout) {
        clearTimeout(sessionTimeout);
      }

      if (u) {
        const signInTimeStr = u.metadata.lastSignInTime;
        const signInTime = signInTimeStr ? new Date(signInTimeStr).getTime() : Date.now();
        const now = Date.now();
        const ONE_HOUR = 60 * 60 * 1000;
        const timeElapsed = now - signInTime;

        if (timeElapsed >= ONE_HOUR) {
          logout();
        } else {
          setUser(u);
          setAuthStatus('authenticated');
          
          sessionTimeout = setTimeout(() => {
            logout();
            alert('로그인 유지 시간(1시간)이 만료되어 자동으로 로그아웃 되었습니다.');
          }, ONE_HOUR - timeElapsed);
        }
      } else {
        setUser(null);
        setAuthStatus('unauthenticated');
      }
    });

    return () => {
      unsubscribe();
      if (sessionTimeout) clearTimeout(sessionTimeout);
    };
  }, []);

  useEffect(() => {
    if (user) {
      const q = query(
        collection(db, 'self_introductions'),
        where('userId', '==', user.uid),
        orderBy('createdAt', 'desc')
      );

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as SelfIntroType));
        setEssays(list);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, 'self_introductions');
      });

      return unsubscribe;
    }
  }, [user]);

  const handleLogin = async () => {
    try {
      await loginWithGoogle();
    } catch (error) {
      console.error(error);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      setViewMode('list');
      setSelectedEssay(null);
    } catch (error) {
      console.error(error);
    }
  };

  const handleCreateNew = () => {
    setSelectedEssay({
      userId: user?.uid || '',
      company: '',
      jobRole: '',
      question: '',
      content: '',
      aiAnalysis: '',
      createdAt: null,
      updatedAt: null,
    });
    setAiResult('');
    setViewMode('editor');
    setActiveTab('editor');
  };

  const handleSave = async (essay: SelfIntroType) => {
    if (!user) return;
    
    // 빈칸 제출 방지 체크
    if (!essay.company?.trim() || !essay.jobRole?.trim() || !essay.question?.trim() || !essay.content?.trim()) {
      showToast('error', '회사명, 직무, 질문, 본론 내용을 모두 채워주시면 완벽한 저장이 가능해요! 😊');
      return;
    }

    setLoading(true);
    try {
      const data = {
        userId: user.uid,
        company: essay.company || '',
        jobRole: essay.jobRole || '',
        question: essay.question || '',
        content: essay.content || '',
        aiAnalysis: essay.aiAnalysis || '',
        updatedAt: getServerTimestamp(),
      };

      if (essay.id) {
        const essayDoc = doc(db, 'self_introductions', essay.id);
        await updateDoc(essayDoc, {
          ...data,
        });
      } else {
        await addDoc(collection(db, 'self_introductions'), {
          ...data,
          createdAt: getServerTimestamp(),
        });
      }
      setLoading(false);
      setViewMode('list');
      setSelectedEssay(null);
      showToast('success', '자기소개서가 성공적으로 저장되었습니다! 🎉');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'self_introductions');
      setLoading(false);
      showToast('error', '저장에 실패했어요. 잠시 후 다시 시도해주세요. 🥺');
    }
  };

  const handleDeleteConfirmed = async (id: string) => {
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, 'self_introductions', id));
      setDeleteId(null);
      showToast('success', '문서가 성공적으로 삭제되었습니다. 🗑️');
      if (selectedEssay?.id === id) {
        setViewMode('list');
        setSelectedEssay(null);
        setActiveTab('editor');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'self_introductions/' + id);
      showToast('error', '삭제에 실패했어요. 네트워크 상태를 확인해주세요. 🥺');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedEssay) return;
    
    if (!selectedEssay.company?.trim() || !selectedEssay.jobRole?.trim() || !selectedEssay.question?.trim() || !selectedEssay.content?.trim()) {
      showToast('error', '정확한 AI 분석을 위해 모든 항목(회사명, 직무, 질문, 내용)을 채워주세요! 🤖');
      return;
    }

    setLoading(true);
    try {
      const result = await analyzeSelfIntroduction(
        selectedEssay.company,
        selectedEssay.jobRole,
        selectedEssay.question,
        selectedEssay.content
      );
      setAiResult(result || '');
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleAutoDraft = async () => {
    if (!selectedEssay) return;

    if (!selectedEssay.company?.trim() || !selectedEssay.jobRole?.trim() || !selectedEssay.question?.trim()) {
       showToast('error', 'AI 초안을 작성하려면 회사명, 직무, 질문 항목은 필수입니다! 💡');
       return;
    }
    
    let context = selectedEssay.content || '';
    
    // If content is too short or empty, ask for more context
    if (context.length < 20) {
      const keywords = prompt('자기소개서에 포함할 핵심 키워드나 사례를 입력해주세요 (예: 인턴 경험, 소통 능력, 성과 등)');
      if (!keywords) return;
      context = keywords;
    }
    
    setLoading(true);
    try {
      const result = await generateDraft(
        selectedEssay.company,
        selectedEssay.jobRole,
        selectedEssay.question,
        context
      );
      setSelectedEssay({ ...selectedEssay, content: result || '' });
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleMockInterview = async () => {
    if (!selectedEssay?.content?.trim()) {
       showToast('error', '예상 질문을 생성하려면 작성된 본론 내용이 필요해요! 🎙️');
       return;
    }
    setLoading(true);
    try {
      const result = await mockInterview(selectedEssay.content);
      setAiResult(result || '');
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <div className="h-[100dvh] overflow-hidden flex flex-col items-center justify-center bg-[#F1F5F9] px-4">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full bg-white rounded-3xl shadow-2xl p-10 border border-white"
        >
          <div className="flex justify-center mb-8">
            <div className="w-20 h-20 bg-blue-600 rounded-3xl flex items-center justify-center shadow-lg transform rotate-6">
              <BrainCircuit className="w-12 h-12 text-white -rotate-6" />
            </div>
          </div>
          <h1 className="text-4xl font-black text-center text-gray-900 mb-3 tracking-tighter">취업코칭 AI</h1>
          <p className="text-gray-500 text-center mb-10 leading-relaxed font-medium">
            현직 컨설턴트의 시선으로<br />
            당신의 합격 자소서를 완성하세요
          </p>
          <button
            onClick={handleLogin}
            className="w-full flex items-center justify-center gap-4 bg-gray-900 hover:bg-black text-white font-bold py-4 px-8 rounded-2xl transition-all shadow-xl hover:translate-y-[-2px] active:translate-y-[0px]"
          >
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="google" />
            Google 계정으로 시작하기
          </button>
          <p className="mt-8 text-center text-[10px] text-gray-400 uppercase tracking-widest font-bold">
            Securely powered by Firebase Auth
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-[#F8FAFC] text-gray-900 font-sans tracking-tight overflow-hidden text-sm md:text-base">
      {/* Header */}
      <header className="shrink-0 z-50 bg-white/80 backdrop-blur-xl border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 md:h-20 flex items-center justify-between">
          <div 
            className="flex items-center gap-4 cursor-pointer group"
            onClick={() => { setViewMode('list'); setSelectedEssay(null); }}
          >
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-600 rounded-xl group-hover:rotate-12 transition-transform shadow-md shadow-blue-200">
                <BrainCircuit className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
              </div>
              <span className="text-xl sm:text-2xl font-black tracking-tighter text-gray-900 leading-none">취업코칭 AI</span>
            </div>
            <span className="hidden md:inline-flex items-center px-3 py-1 bg-blue-50 text-blue-600 font-bold text-[10px] sm:text-xs rounded-full border border-blue-100 whitespace-nowrap">
              합격을 향한 당신의 스마트한 파트너
            </span>
          </div>
          <div className="flex items-center gap-6">
            <div className="hidden md:flex flex-col items-end">
              <span className="text-sm font-bold text-gray-900">{user?.displayName}</span>
              <span className="text-[10px] uppercase font-bold tracking-wider text-gray-400">{user?.email?.split('@')[0]}</span>
            </div>
            <div className="relative group">
              <img 
                src={user?.photoURL || ''} 
                alt="Profile" 
                className="w-10 h-10 rounded-xl border-2 border-white shadow-md cursor-pointer hover:scale-105 transition-transform"
              />
              <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all py-2 translate-y-2 group-hover:translate-y-0">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 hover:bg-red-50 font-bold transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  로그아웃
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto relative">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-12 min-h-full flex flex-col">
          <AnimatePresence mode="wait">
            {viewMode === 'list' ? (
              <motion.div
                layout
                key="list"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="flex-1 flex flex-col"
              >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                  <div>
                    <h2 className="text-3xl md:text-4xl font-black tracking-tighter text-gray-900 mb-1">대시보드</h2>
                    <p className="text-gray-500 font-medium text-sm md:text-base">총 {essays.length}개의 자기소개서가 저장되어 있습니다.</p>
                  </div>
                  <button
                    onClick={handleCreateNew}
                    className="flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-3.5 md:py-4 rounded-2xl font-bold shadow-2xl shadow-blue-100 transition-all hover:translate-y-[-2px] active:translate-y-[0px] w-full sm:w-auto"
                  >
                    <Plus className="w-5 h-5 stroke-[3]" />
                    새 문서 작성하기
                  </button>
                </div>

              {essays.length === 0 ? (
                <div className="bg-white rounded-[32px] border border-gray-100 py-32 flex flex-col items-center justify-center text-gray-400 shadow-sm">
                  <div className="w-24 h-24 bg-gray-50 rounded-full flex items-center justify-center mb-6">
                    <FileText className="w-10 h-10 opacity-20" />
                  </div>
                  <p className="font-bold text-lg text-gray-500">아직 작성된 자기소개서가 없습니다.</p>
                  <p className="text-sm">지금 바로 첫 번째 합격 자소서를 시작해보세요.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {essays.map((essay) => (
                    <motion.div
                      layout
                      key={essay.id}
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="bg-white rounded-[32px] border border-transparent hover:border-blue-100 p-8 shadow-sm hover:shadow-2xl hover:shadow-blue-50 transition-all cursor-pointer group relative overflow-hidden"
                      onClick={() => {
                        setSelectedEssay(essay);
                        setViewMode('editor');
                        setAiResult('');
                        setActiveTab('editor');
                      }}
                    >
                      {/* Accent bit */}
                      <div className="absolute top-0 left-0 w-2 h-full bg-blue-600 opacity-0 group-hover:opacity-100 transition-opacity" />

                      <div className="relative z-10 flex flex-col h-full">
                        <div className="flex items-center justify-between mb-6">
                          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600 py-1.5 px-3 bg-blue-50 rounded-lg">
                            {essay.company || '회사 미정'}
                          </span>
                        </div>
                        <h3 className="text-2xl font-bold text-gray-900 group-hover:text-blue-600 transition-colors mb-4 line-clamp-1">
                          {essay.jobRole || '직무 미입력'}
                        </h3>
                        <p className="text-gray-500 font-medium line-clamp-3 flex-1">
                          {essay.question || '질문 내용이 없습니다.'}
                        </p>
                        <div className="mt-8 flex items-center justify-between">
                          <div className="flex flex-col">
                            <span className="text-[10px] font-bold text-gray-300 uppercase tracking-widest mb-1">최종 수정</span>
                            <span className="text-xs font-bold text-gray-500">
                              {essay.updatedAt instanceof Timestamp 
                                ? essay.updatedAt.toDate().toLocaleDateString('ko-KR', { year:'numeric', month:'long', day:'numeric' }) 
                                : '방금 전'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-10 h-10 bg-gray-50 rounded-xl flex items-center justify-center group-hover:bg-blue-600 transition-colors shadow-inner">
                              <Edit2 className="w-5 h-5 text-gray-300 group-hover:text-white transition-colors" />
                            </div>
                            <button 
                              onClick={(e) => { e.stopPropagation(); setDeleteId(essay.id!); }}
                              className="w-10 h-10 bg-gray-50 rounded-xl flex items-center justify-center hover:bg-red-500 transition-colors shadow-inner hover:text-white text-gray-300"
                            >
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )) }
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              layout
              key="editor"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="flex flex-col h-full xl:grid xl:grid-cols-12 gap-6 relative flex-1 min-h-[600px] xl:min-h-0"
            >
              <div className="xl:col-span-12 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                <div className="flex items-center justify-between w-full sm:w-auto gap-4">
                  <button 
                  onClick={() => { setViewMode('list'); setSelectedEssay(null); setActiveTab('editor'); }}
                  className="flex items-center gap-2 text-gray-500 hover:text-blue-600 font-bold transition-all group px-2 sm:px-4 py-2 rounded-xl hover:bg-blue-50"
                  >
                    <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
                    <span className="hidden sm:inline">목록으로 돌아가기</span>
                  </button>
                  {/* Mobile Tab Toggle */}
                  <div className="flex xl:hidden bg-gray-100 p-1 rounded-xl">
                    <button 
                       onClick={() => setActiveTab('editor')}
                       className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${activeTab === 'editor' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}
                    >
                       문서 작성
                    </button>
                    <button 
                       onClick={() => setActiveTab('ai')}
                       className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${activeTab === 'ai' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}
                    >
                       AI 코칭
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3 self-end sm:self-auto">
                   {selectedEssay?.id && (
                    <button
                      onClick={() => setDeleteId(selectedEssay.id!)}
                      className="flex items-center gap-1.5 sm:gap-2 bg-white border border-red-200 text-red-600 hover:bg-red-50 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      삭제
                    </button>
                   )}
                   <button
                    onClick={() => handleSave(selectedEssay!)}
                    disabled={loading}
                    className="flex items-center gap-1.5 sm:gap-2 bg-gray-900 hover:bg-black text-white px-4 sm:px-6 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-xl transition-all disabled:opacity-50 active:scale-95"
                  >
                    {loading ? <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" /> : <Save className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                    문서 저장
                  </button>
                </div>
              </div>

              {/* Editor Pane */}
              <div className={`xl:col-span-7 flex-1 min-h-0 flex-col ${activeTab === 'editor' ? 'flex' : 'hidden xl:flex'}`}>
                <div className="bg-white rounded-[24px] xl:rounded-[40px] border border-gray-100 p-6 xl:p-10 shadow-sm flex flex-col flex-1 min-h-0 overflow-y-auto space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-3">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">회사명</label>
                      <input 
                        type="text" 
                        value={selectedEssay?.company}
                        onChange={(e) => setSelectedEssay(prev => prev ? ({ ...prev, company: e.target.value }) : null)}
                        placeholder="예: 현대자동차, 카카오"
                        className="w-full px-6 py-4 rounded-2xl bg-gray-50 border-none focus:ring-4 focus:ring-blue-100 transition-all font-bold text-gray-900"
                      />
                    </div>
                    <div className="space-y-3">
                      <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">직무</label>
                      <input 
                        type="text" 
                        value={selectedEssay?.jobRole}
                        onChange={(e) => setSelectedEssay(prev => prev ? ({ ...prev, jobRole: e.target.value }) : null)}
                        placeholder="예: 서비스 기획, 마케팅"
                        className="w-full px-6 py-4 rounded-2xl bg-gray-50 border-none focus:ring-4 focus:ring-blue-100 transition-all font-bold text-gray-900"
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] ml-2">자기소개서 문항</label>
                    <textarea 
                      value={selectedEssay?.question}
                      onChange={(e) => setSelectedEssay(prev => prev ? ({ ...prev, question: e.target.value }) : null)}
                      placeholder="지원하시는 문항 내용을 입력해주세요."
                      rows={2}
                      className="w-full px-4 sm:px-6 py-4 rounded-2xl bg-gray-50 border-none focus:ring-4 focus:ring-blue-100 transition-all font-bold text-gray-900 resize-none text-sm placeholder:font-medium leading-relaxed"
                    />
                  </div>

                  <div className="space-y-3 flex-1 flex flex-col min-h-0 pb-4">
                    <div className="flex items-center justify-between ml-2">
                       <label className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">본론 내용</label>
                       <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest">{selectedEssay?.content.length || 0} / 500+</span>
                    </div>
                    <div className="relative flex-1 flex flex-col min-h-0">
                      <textarea 
                        value={selectedEssay?.content}
                        onChange={(e) => setSelectedEssay(prev => prev ? ({ ...prev, content: e.target.value }) : null)}
                        placeholder="이곳에 정성껏 자기소개서를 작성해주세요. AI 분석 기능을 통해 합격률을 높일 수 있습니다."
                        className="w-full h-full min-h-[300px] px-6 sm:px-8 py-6 sm:py-8 rounded-[24px] sm:rounded-[32px] bg-gray-50 border-none focus:ring-4 focus:ring-blue-100 transition-all font-medium text-gray-800 leading-loose placeholder:text-gray-300 scrollbar-hide resize-none"
                      />
                      <button
                        onClick={handleAutoDraft}
                        disabled={loading}
                        className="absolute bottom-6 right-6 flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-xl transition-all disabled:opacity-50"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">AI 초안 작성 (500자)</span>
                        <span className="sm:hidden">AI 초안</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* AI Coaching Pane */}
              <div className={`xl:col-span-5 flex-1 min-h-0 flex-col ${activeTab === 'ai' ? 'flex' : 'hidden xl:flex'}`}>
                <div className="bg-white rounded-[24px] xl:rounded-[40px] border border-gray-100 shadow-sm overflow-hidden flex flex-col flex-1 min-h-0">
                  <div className="bg-gray-900 p-6 sm:p-8 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-blue-600 rounded-lg">
                        <BrainCircuit className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <h3 className="text-base sm:text-lg font-black text-white tracking-tight">AI 합격 리포트</h3>
                        <p className="text-[9px] sm:text-[10px] text-gray-400 font-bold tracking-widest uppercase mt-0.5">Gemini 3 Flash Consultation</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 p-4 sm:p-6 bg-gray-50 border-b border-gray-100 shrink-0">
                    <button 
                      onClick={handleAnalyze}
                      disabled={loading || !selectedEssay?.content}
                      className="flex-1 bg-white hover:bg-blue-600 hover:text-white text-blue-600 border border-blue-100 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-xs font-black transition-all shadow-sm hover:shadow-lg disabled:opacity-50 hover:translate-y-[-1px]"
                    >
                      전략 분석
                    </button>
                    <button 
                      onClick={handleMockInterview}
                      disabled={loading || !selectedEssay?.content}
                      className="flex-1 bg-white hover:bg-indigo-600 hover:text-white text-indigo-600 border border-indigo-100 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-xs font-black transition-all shadow-sm hover:shadow-lg disabled:opacity-50 hover:translate-y-[-1px] flex items-center justify-center gap-2"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      예상 질문
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 sm:p-10 space-y-6 scrollbar-hide">
                    {loading ? (
                      <div className="h-full flex flex-col items-center justify-center text-gray-400">
                        <div className="w-16 h-16 relative mb-6">
                           <div className="absolute inset-0 border-4 border-blue-50 rounded-full" />
                           <div className="absolute inset-0 border-4 border-blue-600 rounded-full border-t-transparent animate-spin" />
                        </div>
                        <p className="font-bold text-gray-600">제미나이가 심층 분석 중입니다</p>
                        <p className="text-xs mt-2 font-medium opacity-60">잠시만 기다려 주세요...</p>
                      </div>
                    ) : aiResult ? (
                      <div className="prose prose-sm max-w-none prose-p:leading-loose prose-p:text-gray-600 prose-headings:font-black prose-headings:tracking-tighter prose-strong:text-red-600 prose-strong:bg-red-50 prose-strong:px-1 prose-strong:rounded">
                        <Markdown>{aiResult}</Markdown>
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center space-y-4 sm:space-y-6">
                        <div className="w-16 h-16 sm:w-20 sm:h-20 bg-gray-50 rounded-full flex items-center justify-center">
                          <Search className="w-8 h-8 sm:w-10 sm:h-10 opacity-10" />
                        </div>
                        <div className="max-w-[240px]">
                          <p className="font-bold text-gray-600 text-sm sm:text-base">분석 준비 완료</p>
                          <p className="text-xs mt-2 text-gray-400 leading-relaxed font-medium">상단의 버튼들을 눌러 당신의 자소서를 완벽하게 가다듬어보세요.</p>
                        </div>
                      </div>
                    )}
                  </div>
                  
                  {aiResult && !loading && (
                     <div className="p-4 sm:p-6 bg-blue-50 border-t border-blue-100 shrink-0 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                           <div className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-pulse" />
                           <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">Analysis Completed</p>
                        </div>
                        <button
                          onClick={handleCopy}
                          className="flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-lg border border-blue-100 text-blue-600 text-xs font-bold shadow-sm hover:bg-blue-600 hover:text-white transition-all group"
                        >
                          {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" />}
                          {isCopied ? '복사됨' : '복사하기'}
                        </button>
                     </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        </div>
        
        {viewMode === 'list' && (
          <footer className="py-12 sm:py-20 border-t border-gray-100 bg-white mt-auto shrink-0">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-2 gap-8 sm:gap-12 items-center text-center md:text-left">
               <div className="flex flex-col items-center md:items-start gap-3 sm:gap-4">
                  <div className="flex items-center gap-3">
                     <div className="p-2 bg-gray-900 rounded-lg">
                        <BrainCircuit className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                     </div>
                     <span className="text-xl sm:text-2xl font-black tracking-tighter">취업코칭 AI</span>
                  </div>
                  <p className="text-xs sm:text-sm text-gray-400 font-medium max-w-xs leading-relaxed">
                     전문가의 시선과 AI의 지능이 만났습니다.<br />
                     당신의 새로운 시작을 함께 응원합니다.
                  </p>
               </div>
               <div className="flex flex-col items-center md:items-end gap-2 text-center md:text-right">
                  <p className="text-[9px] sm:text-[10px] font-black text-gray-300 uppercase tracking-[0.3em] mb-1 sm:mb-2">Powered By</p>
                  <div className="flex items-center justify-center md:justify-end gap-6 opacity-30">
                     <img src="https://www.gstatic.com/lamda/images/gemini_wordmark_60811fdaaf493_light_84.6x19.2.png" className="h-3 sm:h-4" alt="Gemini" />
                     <img src="https://www.gstatic.com/mobilesdk/160503_mobilesdk/logo/2x/firebase_28dp.png" className="h-5 sm:h-6" alt="Firebase" />
                  </div>
               </div>
            </div>
          </footer>
        )}
      </main>

      <AnimatePresence>
        {deleteId && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-[32px] p-8 max-w-sm w-full shadow-2xl"
            >
              <h3 className="text-xl font-black text-gray-900 mb-2 text-center">정말 삭제하시겠습니까?</h3>
              <p className="text-gray-500 font-medium mb-8 text-sm text-center">
                삭제된 데이터는 복구할 수 없습니다.
              </p>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setDeleteId(null)}
                  className="flex-1 py-4 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-2xl transition-colors"
                >
                  아니요
                </button>
                <button
                  onClick={() => handleDeleteConfirmed(deleteId)}
                  disabled={isDeleting}
                  className="flex-1 flex items-center justify-center gap-2 py-4 px-4 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold rounded-2xl transition-colors shadow-lg shadow-red-200"
                >
                  {isDeleting ? <Loader2 className="w-5 h-5 animate-spin" /> : '확인'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 친절한 Toast UI 추가 */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className={`fixed bottom-10 left-1/2 -translate-x-1/2 z-[200] flex items-center gap-3 px-6 py-4 rounded-2xl shadow-2xl font-bold ${
              toast.type === 'error' ? 'bg-red-600 text-white shadow-red-200' 
              : toast.type === 'success' ? 'bg-blue-600 text-white shadow-blue-200'
              : 'bg-gray-900 text-white shadow-gray-200'
            }`}
          >
            <span>{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
