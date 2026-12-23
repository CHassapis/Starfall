// first: keeps the browser's install prompt for the Install Starfall button (lib/install.ts)
import "./lib/install";
// before any form validates: no `new Function` under the Content-Security-Policy (lib/zod-config.ts)
import "./lib/zod-config";
import { Toaster } from "@/components/ui/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter, type RouteObject } from "react-router-dom";
import { ThemeProvider } from "./components/theme-provider.tsx";
import { UnitsProvider } from "./components/units-provider.tsx";
import "./index.css";
import AboutPage from "./pages/about/Index.tsx";
import CharactersPage from "./pages/characters/Index.tsx";
import CharactersCreatePage from "./pages/characters/create/Index.tsx";
import CharactersDetailsPage from "./pages/characters/details/Index.tsx";
import { CompendiumPage } from "./pages/compendium/Index.tsx";
import { HomebrewPage } from "./pages/homebrew/Index.tsx";
import { ContentPage } from "./pages/content/Index.tsx";
import { CharacterBuilderPage } from "./pages/characters/builder/builder-page.tsx";
import { PlayerProvider } from "./lib/player.tsx";
import { LandingPage2 } from "./pages/landing/Index.tsx";
// import "./styles/typography.css";
import App, { AppWide } from "./App.tsx";
import { CharacterDetailsPage } from "./pages/characters/builder/index.tsx";
import { DevelopmentPage } from "./pages/development/Index.tsx";
import { LibraryDevelopmentPage } from "./pages/development/library-page.tsx";
import BuilderAppLayout2 from "./pages/layouts/builder-app-layout-2.tsx";
import BuilderAppLayout from "./pages/layouts/builder-app-layout.tsx";
import CharactersLayout from "./pages/layouts/builder-layout.tsx";
import { CampaignsPage } from "./pages/campaigns/campaigns-page";
import { CampaignPage } from "./pages/campaigns/campaign-page";
import { ErrorPage } from "./pages/error-page";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5_000,
      refetchOnWindowFocus: false,
    },
  },
});

// upstream's own trial pages: in a development server only, no part of the site
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      { path: "/app", element: <BuilderAppLayout /> },
      { path: "/app2", element: <BuilderAppLayout2 /> },
      { path: "/development", element: <App />, children: [{ index: true, element: <DevelopmentPage /> }] },
      { path: "/lib", element: <App />, children: [{ index: true, element: <LibraryDevelopmentPage /> }] },
      { path: "/characters/:id/builder", element: <CharactersLayout />, children: [{ index: true, element: <CharacterDetailsPage /> }] },
    ]
  : [];

const router = createBrowserRouter([
  {
    // around every page: an unknown address, a page that could not be loaded, an error while drawing one
    errorElement: <ErrorPage />,
    children: [
      ...developmentRoutes,
      {
        path: "/",
        element: <App />,
        children: [
          { index: true, element: <LandingPage2 /> },
          { path: "about", element: <AboutPage /> },
          { path: "compendium", element: <CompendiumPage /> },
          { path: "homebrew", element: <HomebrewPage /> },
          { path: "encounters", lazy: () => import("./pages/encounters/encounters-page.tsx").then((m) => ({ Component: m.EncountersPage })) },
          { path: "content", element: <ContentPage /> },
        ],
      },
      {
        path: "/characters",
        element: <AppWide />,
        children: [
          { index: true, element: <CharactersPage /> },
          { path: ":id", element: <CharacterBuilderPage /> },
          { path: ":id/play", lazy: () => import("./pages/characters/sheet/interactive-sheet.tsx").then((m) => ({ Component: m.InteractiveSheetPage })) },
          // the upstream test page, still handy for looking at raw registrations and statistics
          { path: ":id/debug", element: <CharactersDetailsPage /> },
          { path: "create", element: <CharactersCreatePage /> },
        ],
      },
      {
        // the Compendium of Lore: its own bundle, loaded when first opened
        path: "/lore",
        element: <AppWide />,
        children: [
          {
            lazy: () => import("./pages/lore/lore-shell.tsx").then((m) => ({ Component: m.LoreShell })),
            children: [
                { index: true, lazy: () => import("./pages/lore/lore-home.tsx").then((m) => ({ Component: m.LoreHome })) },
                { path: "books", lazy: () => import("./pages/lore/library-page.tsx").then((m) => ({ Component: m.BooksPage })) },
                { path: "adventures", lazy: () => import("./pages/lore/library-page.tsx").then((m) => ({ Component: m.AdventuresPage })) },
                { path: "books/:id", lazy: () => import("./pages/lore/book-reader.tsx").then((m) => ({ Component: m.BookReader })) },
                { path: "adventures/:id", lazy: () => import("./pages/lore/book-reader.tsx").then((m) => ({ Component: m.BookReader })) },
                { path: ":category", lazy: () => import("./pages/lore/category-page.tsx").then((m) => ({ Component: m.CategoryPage })) },
                { path: "compare", lazy: () => import("./pages/lore/compare-page.tsx").then((m) => ({ Component: m.ComparePage })) },
                { path: ":category/:key", lazy: () => import("./pages/lore/category-page.tsx").then((m) => ({ Component: m.CategoryPage })) },
            ],
          },
        ],
      },
      {
        path: "/battle",
        element: <AppWide />,
        children: [
          { index: true, lazy: () => import("./pages/battle/battle-index.tsx").then((m) => ({ Component: m.BattleIndexPage })) },
          { path: ":id", lazy: () => import("./pages/battle/battle-page.tsx").then((m) => ({ Component: m.CharacterBattlePage })) },
        ],
      },
      {
        path: "/campaigns",
        element: <AppWide />,
        children: [
          { index: true, element: <CampaignsPage /> },
          { path: ":id", element: <CampaignPage /> },
          { path: ":id/fight/:entryId", lazy: () => import("./pages/campaigns/encounter-page.tsx").then((m) => ({ Component: m.EncounterPage })) },
        ],
      },
      {
        // the printable sheet has no app chrome; its own bundle (pdf-lib, its fonts and pdf.js), loaded when first opened
        path: "/characters/:id/sheet",
        lazy: () => import("./pages/characters/sheet/sheet-page.tsx").then((m) => ({ Component: m.CharacterSheetPage })),
      },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="porcelain" storageKey="starlights-ui-theme">
        <UnitsProvider>
          <PlayerProvider>
            <RouterProvider router={router} />
          </PlayerProvider>
        </UnitsProvider>
        {/* <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" /> */}
        <Toaster />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
