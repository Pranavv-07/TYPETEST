import React, { useState, useMemo } from 'react';
import { TypingTest, TypingMode } from '../types';
import { useApp } from '../context/AppContext';
import {
  Search,
  Code2,
  BookOpen,
  Clock,
  Type,
  Zap,
  Target,
  Filter,
  Layers,
  ArrowRight,
  Trophy,
  CheckCircle2,
  SlidersHorizontal,
  Flame,
  Star
} from 'lucide-react';

interface ExploreTestsPageProps {
  onLaunchTest: (test: TypingTest) => void;
}

export const ExploreTestsPage: React.FC<ExploreTestsPageProps> = ({ onLaunchTest }) => {
  const { tests, submissions, currentUser } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');

  // Filter out custom single-attempt tests created for institutional assignments
  // from the public test explore directory
  const publicTests = useMemo(() => {
    return tests.filter(t => !t.isCustomAssignment);
  }, [tests]);

  // Compute personal bests map for current user
  const personalBests = useMemo(() => {
    const map: Record<string, { wpm: number; accuracy: number }> = {};
    const mySubmissions = submissions.filter(s =>
      s.studentId === currentUser?.id ||
      (currentUser?.rollNo && s.rollNo === currentUser.rollNo) ||
      (currentUser?.name && s.studentName === currentUser.name)
    );

    mySubmissions.forEach(sub => {
      const existing = map[sub.testId];
      if (!existing || sub.netWpm > existing.wpm) {
        map[sub.testId] = { wpm: sub.netWpm, accuracy: sub.accuracy };
      }
    });

    return map;
  }, [submissions, currentUser]);

  // Filtered and searched tests
  const filteredTests = useMemo(() => {
    return publicTests.filter(t => {
      // Category / Mode match
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'code' && t.category !== 'code') return false;
        if (selectedCategory === 'story' && t.category !== 'story') return false;
        if (selectedCategory === 'standard' && t.category !== 'standard') return false;
        if (selectedCategory === 'speed' && (t.timeLimit > 60 || t.category === 'code')) return false;
        if (selectedCategory === 'accuracy' && t.minAccuracy < 95) return false;
      }

      // Difficulty match
      if (selectedDifficulty !== 'all' && t.difficulty !== selectedDifficulty) {
        return false;
      }

      // Programming Language match
      if (selectedLanguage !== 'all' && t.language !== selectedLanguage) {
        return false;
      }

      // Search match
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = t.title.toLowerCase().includes(query);
        const matchesDesc = (t.description || '').toLowerCase().includes(query);
        const matchesLang = (t.language || '').toLowerCase().includes(query);
        const matchesContent = t.content.toLowerCase().includes(query);
        return matchesTitle || matchesDesc || matchesLang || matchesContent;
      }

      return true;
    });
  }, [publicTests, selectedCategory, selectedDifficulty, selectedLanguage, searchQuery]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-in fade-in duration-200">
      {/* Page Header */}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-[#808080]">
              {publicTests.length} Curated Modules
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-semibold text-[#F0F3F4] tracking-tight">
            Explore Typing Tests & Challenges
          </h1>
          <p className="text-xs sm:text-sm text-[#BABABA] leading-relaxed">
            Choose from code algorithms in Python, JavaScript, Java and C++, prose stories, speed sprints, and technical benchmarks.
          </p>
        </div>

        {/* Search Bar in Header */}
        <div className="w-full md:w-80 z-10">
          <div className="relative">
            <Search className="w-4 h-4 text-[#808080] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search tests, languages, topics..."
              className="w-full bg-[#111822] border border-[#282F3A] rounded-2xl pl-10 pr-4 py-3 text-xs text-[#F0F3F4] font-sans placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
            />
          </div>
        </div>
      </div>

      {/* Filter and Category Ribbon */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#282F3A] pb-4">
          {/* Main Category Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Tests', icon: Layers },
              { id: 'code', label: 'Code & Dev', icon: Code2 },
              { id: 'story', label: 'Prose & Stories', icon: BookOpen },
              { id: 'standard', label: 'Classic Drills', icon: Type },
              { id: 'speed', label: 'Speed Sprints (≤60s)', icon: Zap },
              { id: 'accuracy', label: 'High Accuracy (≥95%)', icon: Target }
            ].map(cat => {
              const Icon = cat.icon;
              const isActive = selectedCategory === cat.id;

              return (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#03519B] text-white font-semibold'
                      : 'bg-[#1C242F] border border-[#282F3A] text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#39C0FA]'}`} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* Secondary Filters: Difficulty & Language */}
          <div className="flex items-center gap-2 text-xs font-mono">
            <select
              value={selectedDifficulty}
              onChange={e => setSelectedDifficulty(e.target.value)}
              className="bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2 text-[#F0F3F4] text-xs focus:outline-none focus:border-[#39C0FA]"
            >
              <option value="all">Difficulty: Any</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>

            {selectedCategory === 'code' && (
              <select
                value={selectedLanguage}
                onChange={e => setSelectedLanguage(e.target.value)}
                className="bg-[#111822] border border-[#282F3A] rounded-xl px-3 py-2 text-[#F0F3F4] text-xs focus:outline-none focus:border-[#39C0FA]"
              >
                <option value="all">Language: All</option>
                <option value="python">Python</option>
                <option value="javascript">JavaScript</option>
                <option value="java">Java</option>
                <option value="cpp">C++</option>
                <option value="c">C</option>
                <option value="sql">SQL</option>
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Test Cards Grid */}
      {filteredTests.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredTests.map(test => {
            const pb = personalBests[test.id];
            const wordCount = (test.content.match(/\s*\S+/g) || []).length;

            return (
              <div
                key={test.id}
                className="bg-[#1C242F] border border-[#282F3A] hover:border-[#39C0FA]/40 rounded-2xl p-5 flex flex-col justify-between transition-all group relative overflow-hidden"
              >
                <div className="space-y-3">
                  {/* Category, Difficulty & Language Tags */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap text-xs font-medium">
                      <span className="text-[#BABABA] capitalize">
                        {test.category}
                      </span>
                      {test.language && test.language !== 'none' && (
                        <span className="text-[#39C0FA] font-mono uppercase">
                          · {test.language}
                        </span>
                      )}
                      <span className={`capitalize ${
                        test.difficulty === 'easy'
                          ? 'text-[#3EB75E]'
                          : test.difficulty === 'hard'
                          ? 'text-rose-400'
                          : 'text-[#FF8F3C]'
                      }`}>
                        · {test.difficulty || 'medium'}
                      </span>
                    </div>

                    <div className="text-xs font-mono text-[#808080] flex items-center gap-1.5 shrink-0">
                      <Clock className="w-3.5 h-3.5 text-[#808080]" />
                      <span>{test.timeLimit}s</span>
                      <span className="text-[#282F3A]">•</span>
                      <span>{wordCount}w</span>
                    </div>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="text-base font-semibold text-[#F0F3F4] group-hover:text-[#39C0FA] transition-colors">
                      {test.title}
                    </h3>
                    <p className="text-xs text-[#BABABA] line-clamp-2 mt-1 leading-relaxed">
                      {test.description || 'Standard technical keyboard assessment module.'}
                    </p>
                  </div>

                  {/* Preview Snippet */}
                  <div className="bg-[#101214] p-2.5 rounded-xl border border-[#282F3A] font-mono text-xs text-[#808080] line-clamp-2 select-none">
                    {test.content}
                  </div>
                </div>

                {/* Footer Strip & Launch Button */}
                <div className="pt-4 mt-4 border-t border-[#282F3A] space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#808080]">Target Accuracy:</span>
                    <span className="font-semibold text-[#F47025]">{test.minAccuracy}%</span>
                  </div>

                  {pb && (
                    <div className="p-2 rounded-xl bg-[#101214] border border-[#39C0FA]/25 flex items-center justify-between text-xs font-mono">
                      <span className="text-[#BABABA] flex items-center gap-1.5">
                        <Trophy className="w-3.5 h-3.5 text-[#F8B81F]" />
                        <span>Best:</span>
                      </span>
                      <span className="text-[#39C0FA] font-semibold">
                        {pb.wpm} WPM <span className="text-[#F47025]">({pb.accuracy}%)</span>
                      </span>
                    </div>
                  )}

                  <button
                    onClick={() => onLaunchTest(test)}
                    className="w-full py-2.5 rounded-xl font-semibold text-xs bg-[#03519B] hover:bg-[#0464BC] text-white transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Start Test</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-[#1C242F] border border-[#282F3A] rounded-3xl p-12 text-center space-y-3 max-w-lg mx-auto">
          <Search className="w-10 h-10 text-[#808080] mx-auto" />
          <h3 className="text-lg font-bold text-[#F0F3F4]">No matching tests found</h3>
          <p className="text-xs text-[#BABABA]">
            Try adjusting your search keywords or switching category filters.
          </p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('all');
              setSelectedDifficulty('all');
              setSelectedLanguage('all');
            }}
            className="px-4 py-2 rounded-xl bg-[#111822] text-[#F0F3F4] hover:bg-[#22272E] border border-[#282F3A] text-xs font-bold transition-colors cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      )}
    </div>
  );
};
