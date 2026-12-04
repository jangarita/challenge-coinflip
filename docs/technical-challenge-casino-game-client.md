# **Technical Challenge: Casino Game Client**

# **Candidate brief**

**The scenario.** Draftea is building its own casino games. Our backend decides every outcome; the game client only plays it back, fast and beautifully, in a phone browser. We'd like you to build a small version of that client and, more importantly, tell us how you thought about it. Real money will move through this client, so assume it runs on devices and networks you don't control.

**Time box.** Spend no more than 12 hours across one weekend or 3 days. **The maximum time to present is 3 days**. That is not enough to do everything below well, and we know it. Build what you think best shows your skills: you decide what is in scope and what is not, and that choice is part of what we evaluate. Tell us where you stopped and why; a clearly marked rough edge is fine, a hidden one is not.

Rules

* Use any language, engine or framework that runs in a mobile browser. The choice is yours and we will ask you to defend it.

* Use AI coding tools freely. We expect it. Keep the log described under Deliverables: what you asked, what you kept, what you rejected and why.

* The client must never compute or randomize an outcome. The mock server we give you is the only source of results.

* No external game-dev libraries are banned; cite anything you pull in and say why.

* You may use free placeholder art and sound. We grade feel and timing, not illustration.

* Send a Git repository with a README. Commit as you go; the history is part of the story.

## **What we care about, in order**

* The quality of your reasoning about design decisions.

* A clean separation between what the server decides and what the client shows.

* A game that feels good on a phone-sized screen.

* Code we could grow into a framework for ten more games.

We do not care about pixel-perfect art, a complete paytable, or every edge case. We would rather read one well-argued decision than ten unexplained features.

## **The game**

Build a coin flip game: the player picks heads or tails, places a bet, and the server returns the result and the payout. Every flip's result and multiplier come from a mock server we provide, reached over a single WebSocket per player.

**Multiplier rule.** The server quotes a multiplier before each flip, and it depends on the bet size: smaller bets earn a higher multiplier, larger bets a lower one. The client asks for the quote when the bet changes and listens for pushed quote changes and must display exactly what the server quoted; it never computes the multiplier itself. The fixture tiers are:

| Bet range | Multiplier quoted | Payout on a win |
| :---- | :---- | :---- |
| 1 to 20 | 1.95x | bet × 1.95 (bet 20 → 39.00) |
| 21 to 100 | 1.90x | bet × 1.90 (bet 50 → 95.00) |
| 101 to 500 | 1.85x | bet × 1.85 (bet 200 → 370.00) |
| 501 and above | 1.80x | bet × 1.80 (bet 1,000 → 1,800.00) |

The tiers can change between candidates; design for a quote, not for these numbers.

## **Core (expected)**

* Heads/Tails selection, bet selector with the quoted multiplier and potential win shown live, Flip button.

* A coin flip animation that lands on the server's result; the animation must be able to land on either side from any starting state.

* Win and loss presentation: the payout counts up. When and how the balance updates is your call, but every balance you show comes from the server.

* A Turbo/skip that cuts the animation short without changing the result.

* Portrait and landscape layouts; playable on a 390×844 phone viewport and on desktop.

* A loading screen with a progress bar; first interactive within 3 seconds on a throttled mobile connection (1.6 Mbps down, 750 kbps up, 150 ms latency).

* Audio: flip, land, win; must work after the mobile browser's first tap.

## **Resilience (expected)**

* If the page reloads or the socket drops mid-flip, the game reconnects with its session, picks up the open round from welcome, and finishes playing it back correctly, including the multiplier the server applied.

* If the server returns an error or times out, the game shows a recoverable state; it never shows a result it did not receive.

* If the quoted multiplier changes between the quote and the flip (the server returns the one it applied), the client shows the applied value and tells the player.


## **Server contract (WebSocket)**

The mock server speaks JSON over a single WebSocket per player session. The client connects to a specific game, identifies the player, and then exchanges request/response messages plus server-pushed events. Every client message carries a reqId the server echoes back, so the client can match replies and detect lost ones.

wss://\<host\>/games/{gameId}?userId={userId}\&sessionId={sessionId?}  
   
// Client \-\> Server (every message: { reqId: string, type: string, ...payload })  
{ type: 'hello',        clientVersion: string }  
{ type: 'get\_balance' }  
{ type: 'get\_quote',    bet: number }  
{ type: 'get\_open\_round' }  
{ type: 'place\_round',  bet: number, pick: 'heads' \| 'tails', quoteId: string }  
{ type: 'ack\_round',    roundId: string }  
{ type: 'ping' }  
   
// Server \-\> Client, replies (same reqId as the request)  
{ reqId, type: 'welcome',    sessionId: string, gameId: string, userId: string, balance: number, openRound: Round \| null }  
{ reqId, type: 'balance',    balance: number }  
{ reqId, type: 'quote',      quoteId: string, bet: number, multiplier: number, expiresAt: string }  
{ reqId, type: 'open\_round', round: Round \| null }  
{ reqId, type: 'round',      round: Round }                       // reply to place\_round  
{ reqId, type: 'acked',      roundId: string, balance: number }  
{ reqId, type: 'pong' }  
{ reqId, type: 'error',      code: 'INVALID\_BET' \| 'QUOTE\_EXPIRED' \| 'ROUND\_OPEN' \| 'INTERNAL', message: string }  
   
// Server \-\> Client, pushed events (no reqId)  
{ type: 'balance\_changed', balance: number }  
{ type: 'quote\_changed',   quoteId: string, bet: number, multiplier: number }   // tiers moved while the player idles  
{ type: 'session\_replaced' }   // same userId connected from another tab; this socket closes next  
   
Round \= {  
  id: string,  
  bet: number,  
  pick: 'heads' \| 'tails',  
  result: 'heads' \| 'tails',  
  multiplier: number,          // the one the server applied  
  payout: number,              // bet \* multiplier on a win, 0 on a loss  
  streak?: { offered: boolean, multiplier: number },  
  state: 'open' \| 'acked'  
}

### **Connection rules**

* The first message after connecting must be hello; the server answers welcome with the balance and any open round, so a reconnect needs no separate call to resume.

* Pass the sessionId from the last welcome on reconnect; the server resumes that session and re-sends any reply the client missed while offline.

* The server sends no heartbeat; the client is responsible for ping and for deciding when the connection is dead.

* One active socket per userId and gameId; a second connection replaces the first.

* Only one round may be open at a time; place\_round while a round is open returns ROUND\_OPEN.

* The mock server injects, by fixture, a 2-second delay on some replies, a 500-equivalent INTERNAL error on roughly 1 in 15 place\_round requests, and drops the socket once every few minutes. Design for it rather than around it.

## **Round lifecycle**

**The client only moves forward on data the server confirmed**

<span style="color:#474642">Round lifecycle the mock server exposes; the dashed path is what the challenge tests</span>

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, system-ui, sans-serif", "fontSize": "16px", "primaryColor": "#ffffff", "primaryTextColor": "#454440", "primaryBorderColor": "#c0bfb3", "lineColor": "#d5d4cb", "edgeLabelBackground": "#ffffff"}}}%%
flowchart LR
    Idle["<span style='color:#000000'><b>Idle</b></span><br/><span style='color:#4d4c49'>hello → welcome</span>"] --> Requesting["<span style='color:#000000'><b>Requesting</b></span><br/><span style='color:#4d4c49'>place_round, coin flips</span>"]
    Requesting --> Presenting["<span style='color:#000000'><b>Presenting</b></span><br/><span style='color:#51504c'>land on server result</span>"]
    Presenting --> Acknowledging["<span style='color:#000000'><b>Acknowledging</b></span><br/><span style='color:#4d4c49'>ack_round → acked</span>"]
    Acknowledging --> Settled["<span style='color:#000000'><b>Settled</b></span><br/><span style='color:#4d4c49'>balance updated from ack</span>"]
    Settled -->|"next flip"| Idle

    Requesting -.->|"socket drop, reload or error"| Recovering["<span style='color:#000000'><b>Recovering</b></span><br/><span style='color:#41403f'>reconnect with sessionId</span>"]
    Recovering -.->|"welcome carries open round: replay it"| Presenting
    Recovering -.->|"openRound null: show balance, return to Idle"| Idle

    classDef active fill:#e5effa,stroke:#1e71d4,stroke-width:2px,color:#000000
    classDef recovery fill:#f5eddb,stroke:#faaf0f,stroke-width:2px,color:#000000
    class Presenting active
    class Recovering recovery
```

*round lifecycle · 5 states plus recovery*

The happy path runs left to right; Recovering is entered from any interruption, reconnects the socket with the saved session, and must land the player back in a consistent state without inventing a result.

## **Deliverables**

Six things, all in the repository. Items 2 to 4 are worth more than item 1\.

1. **The game**, with a README that gets it running in under five commands and a public URL or short screen recording from a real phone.

2. **DECISIONS.md**: a decision log, one entry per meaningful choice. Each entry: the decision, the options you considered, why you chose this one, what you would revisit with more time. Aim for 8 to 15 entries. The Guided questions below must be covered.

3. **ARCHITECTURE.md**: one page plus one diagram. How the code is layered, where the server boundary is, what is game-specific versus framework, how a second game would reuse it.

4. **AI\_LOG.md**: how you used AI tools. For each significant interaction: what you asked, whether you kept, changed or rejected the output, and why. Include at least two cases where you rejected or corrected the tool. We will ask about these.

5. **PERFORMANCE.md**: what you measured, on which device or emulation, and what you changed because of it. A screenshot of a profiler or a short table is enough. Include your first-load size.

6. **KNOWN\_GAPS.md**: what you decided to leave out or leave rough, and why. You choose your own scope; this is where you tell us about it.

## **Guided questions for the decision log**

Answer these in DECISIONS.md, in your own words and in as much depth as you think the choice deserves. There is no right answer; there are well-reasoned and poorly reasoned ones.

### **Stack**

* Why this engine, language or framework? What did you give up by not choosing the main alternative? How does your choice behave on a low-end Android phone?

* What would change in your choice if Draftea asked for twenty games over two years, built by a team of five?

### **Server boundary**

* Where exactly does "the server decided" end and "the client shows" begin in your code? How did you keep outcome data out of presentation logic?

* How do you handle a socket drop or reload mid-flip? Walk us through reconnection, the state your client reconstructs from welcome, and what it refuses to trust.

* The server fails on about 1 in 15 flips and drops the socket now and then. What does the player see in each case, and why is that the right thing to show? How do you tell a lost reply from a slow one?

### **Trust and security**

* The contract identifies the player with a userId in the URL. What would have to change before this client handles real money, and which of those changes belong to the client?

* What would someone with DevTools try first in your client, and what stops them?

### **Presentation and feel**

* How did you decide the timing of the flip, the landing, anticipation and win celebrations? What did you try and reject?

* How does Turbo or skip work without ever changing what is shown as the result?

### **Architecture**

* Which parts of your code are game-specific and which are reusable? What would a second game need to change?

* What is your asset loading strategy, and how did you decide what loads before first interaction?

### **Working method**

* Give two examples where an AI tool proposed something you rejected. What was wrong with it, and how did you know?

* What did you test, what didn't you, and why?

* What is the one thing in this repo you are least sure about, and how would you find out whether you were right?

Repo to fork: [https\://github.com/Drafteame/challenge-coinflip](https://github.com/Drafteame/challenge-coinflip)