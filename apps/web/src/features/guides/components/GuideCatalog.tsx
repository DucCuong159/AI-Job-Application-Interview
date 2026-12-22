"use client";

import * as React from "react";
import Link from "next/link";
import {
  INDUSTRY_LABELS,
  type GuideTopicSummaryDto,
  type IndustryType,
} from "@career-os/shared";
import { ArrowRight, BookOpen, Clock, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface GuideCatalogProps {
  guides: readonly GuideTopicSummaryDto[];
}

export function GuideCatalog({ guides }: GuideCatalogProps) {
  const [selectedIndustry, setSelectedIndustry] = React.useState<"ALL" | IndustryType>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");

  const availableIndustries = React.useMemo(() => {
    const seen = new Set<IndustryType>();
    for (const guide of guides) {
      seen.add(guide.industry);
    }
    return Array.from(seen);
  }, [guides]);

  const filteredGuides = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return guides.filter((guide) => {
      if (selectedIndustry !== "ALL" && guide.industry !== selectedIndustry) {
        return false;
      }
      if (!q) return true;
      return (
        guide.title.toLowerCase().includes(q) ||
        guide.summary.toLowerCase().includes(q) ||
        INDUSTRY_LABELS[guide.industry].toLowerCase().includes(q)
      );
    });
  }, [guides, selectedIndustry, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedIndustry("ALL")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              selectedIndustry === "ALL"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Tất cả ({guides.length})
          </button>
          {availableIndustries.map((industry) => (
            <button
              key={industry}
              type="button"
              onClick={() => setSelectedIndustry(industry)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                selectedIndustry === industry
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {INDUSTRY_LABELS[industry]}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Tìm chủ đề, từ khóa..."
            aria-label="Tìm kiếm cẩm nang phỏng vấn"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {filteredGuides.length === 0 ? (
        <Card className="border-dashed border-slate-300 bg-slate-50/70">
          <CardContent className="space-y-2 py-12 text-center">
            <BookOpen className="mx-auto h-6 w-6 text-slate-400" />
            <p className="text-sm font-medium text-slate-800">
              Không tìm thấy cẩm nang phù hợp
            </p>
            <p className="text-xs text-slate-500">
              Thử bỏ bộ lọc ngành hoặc đổi từ khóa tìm kiếm.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredGuides.map((guide) => (
            <Link
              key={guide.id}
              href={`/interview-guides/${encodeURIComponent(guide.slug)}`}
              className="group block h-full"
            >
              <Card className="flex h-full flex-col border-slate-200 bg-white transition group-hover:border-slate-400 group-hover:shadow-sm">
                <CardHeader className="space-y-2 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary" className="text-[11px]">
                      {INDUSTRY_LABELS[guide.industry]}
                    </Badge>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Clock className="h-3 w-3" />
                      {guide.readingTimeMin} phút
                    </span>
                  </div>
                  <CardTitle className="text-base leading-snug text-slate-900 group-hover:text-slate-700">
                    {guide.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="mt-auto space-y-3 pt-0">
                  <CardDescription className="line-clamp-3 text-xs leading-relaxed text-slate-600">
                    {guide.summary}
                  </CardDescription>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
                    Đọc cẩm nang
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
