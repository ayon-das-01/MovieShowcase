# MovieShowcase

A deterministic, server-driven single-page web application (SPA) that simulates a movie store showcase using **ASP.NET Core (Minimal API)**, **Bogus**, and a modular **JavaScript ES module** frontend over **Bootstrap 5**.

## Features

- **Config-Driven Localization**: Loads locale definitions from `Data/locales.json` (`en-US`, `de-DE`, and `bn-BD`), including optional `bogusLocale` mappings and external `personNames` fallback pools so new regions can be added without recompiling C#.
- **Deterministic Seeded Generation**: Uses stream-derived seeds (`DeterministicRng`) so identical seed values, locales, and record indices reproduce the same catalog data and trailer specs across sessions.
- **Independent Toolbar Controls**: Horizontal controls for language, custom seed (48-bit+ with random seed generation), average likes, and average reviews update dynamically without manual submit buttons.
  - Changing **likes** or **reviews** updates metrics independently without altering core movie metadata.
  - Changing **seed** or **language** regenerates titles, genres, cast, reviews, and trailers.
- **Dual Display Modes**:
  - **Table View**: Paginated rows with expandable/collapsible details, trailer freeze-frame/playback triggers, likes, and reviews.
  - **Gallery View**: Infinite-scrolling card batches that reset on parameter changes.
- **No Auth or Data Persistence Required**: Generates pages in memory on demand without storing generated records in a database.

## Tech Stack

- **Backend**: ASP.NET Core Minimal API, C#, `Bogus`, `MovieGeneratorService`
- **Frontend**: Vanilla ES Modules, Bootstrap 5
- **Config**: `Data/locales.json`

## Project Structure

```text
MovieShowcase/
├── .vscode/
│   └── launch.json
└── MovieShowcase/
    ├── Data/
    │   └── locales.json
    ├── Models/
    │   ├── DeterministicRng.cs
    │   └── MovieDtos.cs
    ├── Properties/
    ├── Services/
    │   └── MovieGeneratorService.cs
    ├── wwwroot/
    │   ├── css/
    │   │   └── app.css
    │   ├── js/
    │   │   ├── api.js
    │   │   ├── galleryView.js
    │   │   ├── main.js
    │   │   ├── state.js
    │   │   ├── tableView.js
    │   │   └── trailerPlayer.js
    │   └── index.html
    ├── appsettings.json
    ├── appsettings.Development.json
    └── MovieShowcase.csproj

And when running from the outer `MovieShowcase` folder, point `dotnet run` at `.\MovieShowcase\MovieShowcase.csproj` (or `cd` into the inner `MovieShowcase` directory first)[cite: 8].

