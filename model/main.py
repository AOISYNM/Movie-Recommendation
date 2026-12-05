from fastapi import FastAPI
import random
import time

app = FastAPI()

users = ["Alex", "Sam", "Ghost", "Pixel", "404"]
#test api endpoints
#Five more days left until the end of the semester, and I have to finish this project.
#Second last day
@app.get("/")
def home():
    return {"message": "Server is running just fake."}

@app.get("/random")
def random_number():
    return {
        "number": random.randint(1, 9999),
        "status": "chaotic"
    }

@app.get("/user")
def random_user():
    return {"user": random.choice(users)}

@app.get("/status")
def status():
    return {
        "server": "running",
        "uptime": time.time(),
        "mood": random.choice(["happy", "angry", "confused"])
    }

@app.get("/calculate/{x}/{y}")
def calculate(x: int, y: int):
    return {
        "sum": x + y,
        "difference": x - y,
        "product": x * y,
        "division": x / y if y != 0 else "Cannot divide by zero 💀"
    }

@app.get("/chaos")
def chaos():
    return {
        "message": random.choice([
            "Everything is under control.",
            "Absolutely nothing is under control.",
            "404: sanity not found.",
            "Why did you call this endpoint?"
        ]),
        "random_value": random.random()
    }