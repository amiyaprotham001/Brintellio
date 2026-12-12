// Development examples only; these records do not represent real content or activity.
export interface DashboardUpdate {
  id: string;
  title: string;
  description: string;
  category: string;
}

export interface DashboardNewsItem {
  id: string;
  title: string;
  summary: string;
  source: string;
}

export interface DashboardTrendingTopic {
  id: string;
  topic: string;
  description: string;
}

export interface DashboardResearchItem {
  id: string;
  title: string;
  summary: string;
  source: string;
}

export interface DashboardDocument {
  id: string;
  title: string;
  description: string;
  format: string;
}

export interface DashboardReadingItem {
  id: string;
  title: string;
  source: string;
  progressPercent: number;
}

export interface DashboardListeningItem {
  id: string;
  title: string;
  source: string;
  positionSeconds: number;
  durationSeconds: number;
}

export interface DashboardSavedResource {
  id: string;
  title: string;
  source: string;
  kind: "article" | "research" | "document";
}

export interface DashboardMonitor {
  id: string;
  topic: string;
  description: string;
  status: "active" | "paused";
}

export interface DashboardActivity {
  id: string;
  description: string;
  kind: "saved" | "reading" | "monitoring";
}

export interface DashboardFixtures {
  label: string;
  updates: DashboardUpdate[];
  news: DashboardNewsItem[];
  trendingTopics: DashboardTrendingTopic[];
  recentResearch: DashboardResearchItem[];
  documents: DashboardDocument[];
  continueReading: DashboardReadingItem[];
  continueListening: DashboardListeningItem[];
  savedResources: DashboardSavedResource[];
  monitoring: DashboardMonitor[];
  activity: DashboardActivity[];
}

export const dashboardFixtures: DashboardFixtures = {
  label: "Fictional development examples",
  updates: [
    {
      id: "update-example-1",
      title: "Example workspace update",
      description: "A sample collection is ready to explore.",
      category: "Example update",
    },
    {
      id: "update-example-2",
      title: "Example monitoring update",
      description: "A sample topic has been added to the workspace.",
      category: "Example update",
    },
  ],
  news: [
    {
      id: "news-example-1",
      title: "Example: a neighborhood tests shared gardens",
      summary: "A fictional community explores shared growing spaces.",
      source: "Example Newsroom",
    },
    {
      id: "news-example-2",
      title: "Example: a library experiments with workshops",
      summary: "A fictional library considers new learning formats.",
      source: "Example Newsroom",
    },
  ],
  trendingTopics: [
    { id: "topic-example-1", topic: "Example: shared gardens", description: "A fictional topic about community spaces." },
    { id: "topic-example-2", topic: "Example: library workshops", description: "A fictional topic about local learning." },
  ],
  recentResearch: [
    {
      id: "research-example-1",
      title: "Example study: designing shared spaces",
      summary: "A fictional overview of approaches to shared spaces.",
      source: "Example Research Group",
    },
    {
      id: "research-example-2",
      title: "Example study: learning in small groups",
      summary: "A fictional overview of small-group learning.",
      source: "Example Research Group",
    },
  ],
  documents: [
    { id: "document-example-1", title: "Example planning notes", description: "Fictional notes for a sample project.", format: "Notes" },
    { id: "document-example-2", title: "Example research outline", description: "A fictional outline for a sample study.", format: "Outline" },
  ],
  continueReading: [
    { id: "reading-example-1", title: "Example: a neighborhood tests shared gardens", source: "Example Newsroom", progressPercent: 40 },
    { id: "reading-example-2", title: "Example study: designing shared spaces", source: "Example Research Group", progressPercent: 70 },
  ],
  continueListening: [
    { id: "listening-example-1", title: "Example audio: shared spaces", source: "Example Audio Studio", positionSeconds: 180, durationSeconds: 600 },
    { id: "listening-example-2", title: "Example audio: learning together", source: "Example Audio Studio", positionSeconds: 90, durationSeconds: 480 },
  ],
  savedResources: [
    { id: "saved-example-1", title: "Example: a neighborhood tests shared gardens", source: "Example Newsroom", kind: "article" },
    { id: "saved-example-2", title: "Example study: designing shared spaces", source: "Example Research Group", kind: "research" },
  ],
  monitoring: [
    { id: "monitor-example-1", topic: "Example: shared gardens", description: "A fictional topic being monitored.", status: "active" },
    { id: "monitor-example-2", topic: "Example: library workshops", description: "A fictional topic with monitoring paused.", status: "paused" },
  ],
  activity: [
    { id: "activity-example-1", description: "Example: saved a fictional article.", kind: "saved" },
    { id: "activity-example-2", description: "Example: continued reading a fictional study.", kind: "reading" },
    { id: "activity-example-3", description: "Example: added a fictional monitoring topic.", kind: "monitoring" },
  ],
};
