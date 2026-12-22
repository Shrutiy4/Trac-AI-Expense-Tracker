"""Offline categorization comparison using synthetic examples only."""
import json
import pathlib
import subprocess

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, classification_report
from sklearn.pipeline import make_pipeline

ROOT = pathlib.Path(__file__).resolve().parent

# Separate authored training and evaluation descriptions. No user data.
EXAMPLES = {
    "Food": (
        ["Swiggy lunch order", "Zomato dinner delivery", "restaurant meal", "coffee cafe", "pizza takeaway", "food delivery payment"],
        ["UPI SWIGGY ORDER884", "Zomato biryani dinner", "neighborhood cafe breakfast"]),
    "Groceries": (
        ["grocery vegetables", "supermarket weekly basket", "groceries fruit", "BigBasket milk", "Blinkit pantry", "hypermarket staples"],
        ["supermarket vegetables", "BigBasket rice delivery", "Blinkit household groceries"]),
    "Transport": (
        ["Uber ride", "metro ticket", "petrol station", "taxi fare", "parking toll", "Ola cab"],
        ["UPI UBER TRIP", "metro railway pass", "diesel fuel payment"]),
    "Healthcare": (
        ["hospital visit", "pharmacy medicine", "doctor consultation", "medical clinic", "healthcare lab", "pharmacy tablets"],
        ["clinic consultation", "medical lab test", "city pharmacy prescription"]),
    "Shopping": (
        ["Amazon headphones", "Flipkart clothes", "retail shoes", "shopping jacket", "Myntra apparel", "ecommerce electronics"],
        ["Amazon online purchase", "Flipkart laptop", "retail clothing store"]),
    "Entertainment": (
        ["Netflix subscription", "Spotify music", "cinema ticket", "movie theatre", "streaming service", "entertainment concert"],
        ["Netflix monthly charge", "cinema evening show", "Spotify premium"]),
    "Utilities": (
        ["electricity bill", "internet broadband", "water bill", "mobile recharge", "utility gas bill", "broadband payment"],
        ["electricity meter payment", "internet connection bill", "mobile recharge prepaid"]),
    "Education": (
        ["school fees", "college tuition", "university course fee", "education books", "tuition payment", "school course materials"],
        ["university tuition fee", "college course payment", "school admission fees"]),
    "Rent": (
        ["house rent", "landlord payment", "house lease", "monthly rent", "rent transfer", "landlord lease payment"],
        ["monthly house lease", "rent to landlord", "apartment rent payment"]),
    "EMI": (
        ["loan repayment", "monthly EMI", "loan installment", "vehicle EMI payment", "loan installment payment", "EMI deduction"],
        ["loan repayment installment", "monthly vehicle EMI", "loan installment debit"]),
    "Other": (
        ["gift donation", "charity contribution", "cash gift", "miscellaneous transfer", "membership gift", "personal gift"],
        ["charity donation", "personal gift transfer", "miscellaneous contribution"]),
}


def main():
    train = [(text, label) for label, (texts, _) in EXAMPLES.items() for text in texts]
    test = [(text, label) for label, (_, texts) in EXAMPLES.items() for text in texts]
    x_train, y_train = zip(*train)
    x_test, y_test = zip(*test)
    assert not set(x_train).intersection(x_test), "Exact text overlap"
    model = make_pipeline(TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True),
                          LogisticRegression(max_iter=1000, random_state=42))
    model.fit(x_train, y_train)
    predicted = model.predict(x_test)
    result = subprocess.run(
        ["node", str(ROOT / "benchmark-categorization-rules.js")],
        input=json.dumps([{"description": text} for text in x_test]),
        text=True, capture_output=True, check=True,
    )
    rules = json.loads(result.stdout)
    for name, predictions in [("Existing rules", rules), ("TF-IDF + logistic regression", predicted)]:
        print(f"\n{name} | accuracy={accuracy_score(y_test, predictions):.3f} "
              f"macro-F1={f1_score(y_test, predictions, average='macro', zero_division=0):.3f}")
        print(classification_report(y_test, predictions, zero_division=0))
    print(f"Training examples: {len(train)}; held-out synthetic examples: {len(test)}")
    print("Synthetic authored examples share vocabulary and are not representative of bank statements.")
    print("No model is deployed. Evaluate on consented, independently labeled data before integration.")


if __name__ == "__main__":
    main()
