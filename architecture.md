flowchart TD
    A[service-usage.json] --> B[Cleaning & Validation]
    B --> C[Clean Records]
    B --> D[Data Quality Report]
    C --> E[Analytics Engine]
    E --> F[Metric Aggregation]
    E --> G[Trend Analysis]
    E --> H[Insight Detection]
    F --> I[Next.js API]
    G --> I
    H --> I
    D --> I
    I --> J[React Dashboard]
    J --> K[Service Filter]
    K --> I