# Twiggy Genie — System Architecture

## 1. Overview

Twiggy Genie is an AI-powered food discovery platform that helps users discover dishes and restaurants based on cravings, dietary preferences, moods, and personal food preferences.

## 2. Technology Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js, TypeScript, Express 5
- **AI Integration:** Google Gemini API
- **Database:** PostgreSQL (Neon in production, PGlite for local development)
- **Authentication:** JWT and bcryptjs
- **AI Tool Integration:** Model Context Protocol (MCP)

## 3. High-Level Architecture

The application follows a modular full-stack architecture.

1. The React frontend provides the user interface for food discovery, recommendations, chat, cart, and orders.
2. The Express backend exposes REST API endpoints and handles application requests.
3. The Genie agent interprets natural-language requests and uses registered tools to interact with application services.
4. Shared service modules handle recommendations, dietary validation, commerce, and user preferences.
5. PostgreSQL stores application data, user information, preferences, carts, and orders.
6. The MCP server exposes selected application capabilities to compatible AI clients.

## 4. Main Backend Modules

| Module | Responsibility |
|---|---|
| `src/services` | Recommendations, dietary checks, commerce, memory, and accounts |
| `src/agent` | AI agent, tool registry, Gemini integration, and approval handling |
| `src/mcp` | MCP server and tool endpoints |
| `src/http` | REST API and website serving |
| `src/db` | Database connection, schema, migrations, and dataset loading |
| `src/eval` | Evaluation utilities |
| `web` | React frontend |
| `tests` | Automated tests |

## 5. AI Recommendation Flow

1. A user describes a craving in natural language.
2. The request is interpreted into structured food preferences and search criteria.
3. The recommendation engine searches the available restaurant and dish dataset.
4. Dietary and allergen restrictions are checked before recommendations are returned.
5. Matching dishes are ranked using relevant criteria such as craving match, price, ratings, and delivery time.
6. Gemini powers the conversational experience when configured, while a rule-based fallback supports requests when the AI service is unavailable.

## 6. Dietary Safety and Order Approval

A shared Dietary Guardian checks whether dishes satisfy the user's dietary preferences and allergen restrictions.

Validation takes place across recommendations, cart updates, order previews, and order placement.

Orders require explicit user approval. The backend enforces confirmation rules rather than relying solely on the AI model.

## 7. Database and Data Flow

The application uses PostgreSQL for persistent storage. The original restaurant and dish dataset is loaded into the database during initialization.

The database schema and migrations are maintained in `src/db`.

## 8. Security

- Passwords are hashed using bcrypt.
- Authenticated API requests use JWT-based authentication.
- User-specific carts, orders, conversations, and preferences are isolated.
- Dietary restrictions and order confirmation are enforced by application code.
- API routes use validation and rate limiting.

## 9. Deployment

The frontend and backend are deployed together as a full-stack application.

Production configuration uses environment variables for database connectivity, authentication secrets, and Gemini API access.

The application is hosted on Render, with Neon PostgreSQL used for persistent database storage.

## 10. Project Structure

The repository separates frontend, backend, services, database logic, AI integration, tests, datasets, and documentation into dedicated directories to keep the application modular and maintainable.
