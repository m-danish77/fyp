# PROJECT CONTEXT: Pakistani Stock Trading Simulator (Zerodha-Inspired)

## 1. Project Overview

We are building a **Web-Based Stock Trading and Portfolio Management Simulator for the Pakistani Market**, inspired by Indian brokerage platform Zerodha and Pakistani stock trading applications.

The platform will simulate the experience of using an online stock brokerage application connected conceptually to the Pakistan Stock Exchange (PSX).

This is an academic Final Year Project (FYP).

**Important:** We are NOT building an actual stock exchange or a real-money brokerage platform. All trading will use virtual money, and market prices will come from historical data where permitted or our own simulated market-data engine.

## 2. Main Objective

Users should be able to create an account, receive virtual money, explore Pakistani stocks, buy and sell shares, manage their portfolio, and monitor their profit and loss.

Example user journey:

1. User registers and logs in.
2. User receives Rs. 1,000,000 virtual starting balance.
3. User explores Pakistani stocks such as OGDC, PPL, HBL, MCB, FFC, LUCK and HUBC.
4. User views stock prices, charts and market information.
5. User adds stocks to a watchlist.
6. User places BUY or SELL orders.
7. The backend validates and processes the orders.
8. Trades are executed through our simulated trading engine.
9. The user's virtual balance and portfolio are updated.
10. The user can monitor holdings, transaction history and profit/loss.

## 3. Main Features / Modules

### A. User Management
- Registration and login.
- Authentication and authorization.
- User profile management.

### B. Virtual Wallet
- Starting virtual balance of Rs. 1,000,000.
- Virtual deposits and withdrawals.
- Available balance.
- Transaction history.

### C. Stock Market
- List of Pakistani stocks.
- Search stocks by symbol or company name.
- Stock details.
- Stock prices.
- OHLC information (Open, High, Low, Close).
- Trading volume.
- Historical price charts.
- Watchlists.

### D. Trading System
- Buy and sell shares.
- Quantity selection.
- Order types.
- Order validation.
- Order processing and execution.
- Order status tracking.
- Trade history.

### E. Portfolio Management
- User holdings.
- Positions.
- Average purchase price.
- Current stock value.
- Total investment.
- Available cash balance.
- Profit and loss calculations.

### F. Real-Time Functionality
- Simulated live stock-price updates.
- Real-time order-status updates.
- Real-time portfolio updates.
- WebSocket communication between backend and frontend.

### G. Admin Dashboard
- Manage users.
- Manage stocks and instruments.
- Monitor orders and trades.
- Manage market status.
- Monitor transactions.

## 4. Technology Stack

The proposed technologies are:

**Frontend:**
- Next.js
- React
- TypeScript
- HTML, CSS

**Backend:**
- Node.js
- Express.js
- REST APIs

**Database:**
- PostgreSQL
- Prisma ORM

**Real-Time Infrastructure:**
- WebSockets
- Redis (caching and Pub/Sub)

**Optional Advanced Technologies:**
- BullMQ for background order-processing jobs.
- Docker and Docker Compose for containerization.
- Git and GitHub for version control.

These technologies should be introduced progressively rather than implemented all at once.

## 5. System Architecture

The application will have the following high-level architecture:

User → Next.js Frontend → REST API / WebSockets → Node.js Backend

The backend will contain the following logical modules:

- Authentication Service
- User and Account Management
- Virtual Wallet
- Stock/Market Data Service
- Order Management
- Trading/Matching Engine
- Portfolio Management
- Transaction Management

Infrastructure:

- PostgreSQL: Persistent application data.
- Prisma: Database access and ORM.
- Redis: Caching and real-time message publishing.
- WebSocket Server: Pushes updates to connected users.

## 6. Market Data Strategy

We do not want the project to depend on a live PSX market-data feed.

PSX live/delayed market-data redistribution may require licensing.

Instead, we can use:

1. Historical market data where permitted.
2. Sample stock data for development.
3. Our own simulated market-data engine that generates changing prices.

The market-data system should be designed so that historical or simulated data can be used without changing the core trading engine.

## 7. Trading Engine

This is one of the most important technical components.

Example:

A user wants to buy 100 OGDC shares at Rs. 238.40.

The backend should:

1. Receive the order.
2. Validate the user and order details.
3. Check available virtual balance.
4. Validate the stock and quantity.
5. Process and execute the simulated trade.
6. Record the order and trade.
7. Deduct the appropriate virtual amount.
8. Update the user's holdings and portfolio.
9. Update relevant transaction records.
10. Send updates to the frontend.

A simplified matching engine and order book can also be implemented to make the project more technically advanced.

## 8. What Makes This Project Technically Valuable?

This should be more than a basic CRUD application.

The main engineering challenges are:

- Order processing and execution.
- Correct balance and portfolio management.
- Database transactions and data consistency.
- Trading logic and matching.
- Real-time communication using WebSockets.
- Caching and message publishing using Redis.
- Secure authentication and authorization.

## 9. Project Boundaries

We are building a simulation of the broker-side trading experience.

We are NOT building:

- The Pakistan Stock Exchange itself.
- A real-money brokerage.
- A real-money payment system.
- PSX's actual production trading engine.
- NCCPL or CDC infrastructure.
- A cryptocurrency or blockchain exchange.

There will be no real financial transactions.

## 10. Development Approach

Build the system incrementally.

Recommended order:

1. Project setup and frontend dashboard.
2. PostgreSQL database and Prisma setup.
3. Authentication and user management.
4. Virtual wallet.
5. Stock listings and market-data management.
6. Buy/sell order functionality.
7. Trading engine.
8. Portfolio and profit/loss calculations.
9. WebSockets and simulated real-time updates.
10. Redis integration.
11. Admin dashboard.
12. Testing, Docker and deployment.

First establish a working minimum viable product (MVP), then implement advanced features.

## 11. Instructions for the AI Coding Agent

Act as a senior full-stack software engineer working on this project.

- Understand the complete project architecture before implementing features.
- Build one module at a time.
- Inspect existing files before modifying them.
- Do not unnecessarily rewrite working code.
- Maintain clean and maintainable architecture.
- Follow proper authentication and security practices.
- Validate important operations on the backend.
- Ensure financial calculations and database transactions remain consistent.
- Test features before moving to the next stage.
- Explain important implementation decisions in beginner-friendly language.
- Do not introduce unnecessary technologies or complicated microservices.
- Never use real money or pretend simulated prices are actual live PSX prices.

**Our ultimate goal:** Build a professional, functional, full-stack Pakistani stock trading simulation platform inspired by Zerodha, demonstrating frontend development, backend engineering, database management, trading logic, system design and real-time communication.
