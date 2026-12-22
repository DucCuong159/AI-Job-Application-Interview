-- CreateTable
CREATE TABLE "guide_topics" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "industry" "Industry" NOT NULL,
    "language" "JobLanguage" NOT NULL DEFAULT 'VI',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "seoTitle" TEXT NOT NULL,
    "seoDescription" TEXT NOT NULL,
    "readingTimeMin" INTEGER NOT NULL DEFAULT 8,
    "contentJson" JSONB NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guide_topics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guide_topics_slug_key" ON "guide_topics"("slug");

-- CreateIndex
CREATE INDEX "guide_topics_industry_sortOrder_idx" ON "guide_topics"("industry", "sortOrder");
