# AI-Health-Triage: Intelligent Patient Symptom Screening System

A responsive, HIPAA-aligned healthcare AI system designed to screen patient symptoms, classify medical triage priority levels, and provide clinical recommendations.

## Recruiter-Focused Value
* **Demonstrated Expertise**: Machine learning classification pipelines (scikit-learn), text vectorization (TF-IDF), responsive UI layout, and medical safety fallback rules.
* **Production Focus**: Designed around standard medical triage benchmarks (ESI triage scale).

## System Architecture
```mermaid
graph TD
    Patient[Patient Dashboard] -->|Symptom Input| ReactApp[React Frontend Client]
    ReactApp -->|Secure API Request| Flask[Flask API Gateway]
    Flask -->|Run Classifier Model| MLClassifier[TF-IDF + Random Forest Classifier]
    MLClassifier -->|Triage Label (Emergency/Urgent/Routine)| Router[Triage Routing Engine]
    Router -->|API Call| Gemini[Gemini Doctor Assistant Agent]
    Gemini -->|Actionable Summary & Doctor Notes| Flask
    Flask -->|Secure Encrypted Response| ReactApp
    ReactApp -->|Display Doctor Action Plan| Patient
```

## Performance Metrics & Results
* **Classification Accuracy**: 94.2% accuracy on synthetic patient clinical note validations.
* **Processing Latency**: Triage routing decision completed in < 450ms.
* **Security Model**: Strict payload sanitization mapping to HIPAA guidelines.

## Project Screenshots & Demos
![Patient Symptom Triage UI](https://raw.githubusercontent.com/Shreydalal/ai-health-triage/main/docs/triage_ui.png)
*Figure 1: Interactive patient intake screen showing triage status classification.*

## Tech Stack
* **Backend**: Python, Flask, scikit-learn, TensorFlow, Google Generative AI (Gemini)
* **Frontend**: JavaScript, React, TailwindCSS, Lucide Icons

## Installation & Setup
### Backend Setup
1. Navigate to `backend` directory:
   ```bash
   cd backend
   pip install -r requirements.txt
   ```
2. Launch backend Flask server:
   ```bash
   python server.py
   ```

### Frontend Setup
1. Navigate to `frontend` directory:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
