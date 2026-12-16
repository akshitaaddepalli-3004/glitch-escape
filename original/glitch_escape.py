import turtle
import tkinter as tk
from tkinter import font as tkFont
import random
import json
import time
import os
import math

# Constants
WINDOW_W, WINDOW_H = 1200, 700
CONTROL_W = 260
CANVAS_W = WINDOW_W - CONTROL_W - 20
CANVAS_H = WINDOW_H - 20
DATA_FILE = "glitch_escape_data.json"

# UI Theme
THEME = {
    "BG": "#1a1a1a",
    "FG": "#e0e0e0",
    "ACCENT": "#00ffff",
    "ACCENT_BTN": "#00b3b3",
    "WARN": "#ff0066",
    "WARN_BTN": "#cc0052",
    "FONT_FACE": "Courier",
    "FONT_SIZE_S": 10,
    "FONT_SIZE_M": 12,
    "FONT_SIZE_L": 18
}

# Difficulty presets
DIFFICULTIES = {
    "Easy": {"count": 6, "move": 10, "delay": 130},
    "Medium": {"count": 10, "move": 16, "delay": 100},
    "Hard": {"count": 16, "move": 24, "delay": 80},
}

SHIELD_DURATION = 2500
SHIELD_COOLDOWN = 8000
POWERUP_SPAWN_RATE = 10000
POWERUP_DURATION = 6000
WIN_TIME_SECONDS = 90
MAX_LEADERBOARD_ENTRIES = 5


# Data management
def load_data():
    default_data = {"high_scores": [], "games_played": 0, "corruption_level": 0}
    if not os.path.exists(DATA_FILE):
        return default_data
    try:
        with open(DATA_FILE, "r") as f:
            data = json.load(f)
            data.setdefault("corruption_level", 0)
            data.setdefault("high_scores", [])
            data.setdefault("games_played", 0)
            return data
    except Exception:
        return default_data


def save_data(data):
    try:
        with open(DATA_FILE, "w") as f:
            json.dump(data, f, indent=2)
    except Exception:
        pass


def add_score_to_leaderboard(score):
    if score <= 0:
        return
    high_scores = state["data"].get("high_scores", [])
    high_scores.append(score)
    high_scores.sort(reverse=True)
    state["data"]["high_scores"] = high_scores[:MAX_LEADERBOARD_ENTRIES]


def get_top_score():
    scores = state["data"].get("high_scores", [])
    return scores[0] if scores else 0


# Game summary
def generate_game_summary(reason="quit"):
    try:
        if state["start_time"]:
            time_played = time.time() - state["start_time"]
            time_played_str = f"{int(time_played // 60)}m {int(time_played % 60)}s"
        else:
            time_played = 0
            time_played_str = "0m 0s"

        from datetime import datetime
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        glitches_destroyed = max(0, (state["score"] // 10) - 1)

        if state["score"] >= 3000:
            rating = "EXCELLENT"
        elif state["score"] >= 2000:
            rating = "GOOD"
        elif state["score"] >= 1000:
            rating = "FAIR"
        else:
            rating = "NEEDS IMPROVEMENT"

        if reason == "won":
            final_message = "Congratulations! You survived the digital corruption!"
            corruption_message = "Corruption level reset to 0!"
        elif reason == "died":
            final_message = "The glitches overwhelmed your system."
            corruption_message = f"Corruption increased to {state['data'].get('corruption_level', 0) + 1}"
        else:
            final_message = "Session terminated by user."
            corruption_message = "Corruption level unchanged."

        summary_content = f"""========================================
GLITCH ESCAPE - GAME SUMMARY
========================================
Date/Time: {timestamp}
Game Result: {"VICTORY" if reason == "won" else "DEFEAT" if reason == "died" else "QUIT"}
Difficulty: {state["difficulty"]}
Corruption Level: {state["data"].get("corruption_level", 0)}

PERFORMANCE METRICS:
-------------------
Final Score: {state["score"]} points
Time Played: {time_played_str}
Player Health: {state["player_health"]}/{state["max_player_health"]}
Glitches Faced: {state["glitch_count"]}
Est. Glitches Destroyed: {glitches_destroyed}
Performance Rating: {rating}

GAME STATISTICS:
---------------
Shield Uses: {max(0, (state["score"] // 5) - 1)}
Power-ups Collected: {max(0, (state["score"] // 50))}
Score Multiplier: {state.get("score_multiplier", 1)}x
Games Played Total: {state["data"].get("games_played", 0) + 1}
Current High Score: {get_top_score()}

DIFFICULTY SETTINGS:
------------------
Glitch Count: {state["glitch_count"]}
Movement Speed: {state["glitch_move_range"]}
Frame Delay: {state["frame_delay"]}ms

FINAL STATUS:
------------
{final_message}
{corruption_message}

========================================
End of Game Summary
========================================
"""
        filename = f"game_summary_{state['data'].get('games_played', 0) + 1}.txt"
        with open(filename, "w") as f:
            f.write(summary_content)
        print(f"Game summary saved to: {filename}")
        return filename
    except Exception as e:
        print(f"Error generating game summary: {e}")
        return None


# Turtle setup
root = tk.Tk()
root.title("⚡ Glitch Escape ⚡")
root.configure(bg=THEME["BG"])

screen_width = root.winfo_screenwidth()
screen_height = root.winfo_screenheight()
root.geometry(f"{screen_width}x{screen_height}+0+0")
root.resizable(False, False)

CANVAS_W = screen_width - CONTROL_W - 20
CANVAS_H = screen_height - 80

font_s = tkFont.Font(family=THEME["FONT_FACE"], size=THEME["FONT_SIZE_S"])
font_m = tkFont.Font(family=THEME["FONT_FACE"], size=THEME["FONT_SIZE_M"])
font_l = tkFont.Font(family=THEME["FONT_FACE"], size=THEME["FONT_SIZE_L"], weight="bold")

main_frame = tk.Frame(root, bg=THEME["BG"])
main_frame.pack(fill=tk.BOTH, expand=True)

canvas_frame = tk.Frame(main_frame, bg=THEME["BG"])
canvas_frame.pack(side=tk.LEFT, fill=tk.BOTH, expand=True, padx=(10, 5), pady=10)

control_frame = tk.Frame(main_frame, width=CONTROL_W, bg=THEME["BG"], padx=10, pady=10)
control_frame.pack(side=tk.RIGHT, fill=tk.Y)
control_frame.pack_propagate(False)

canvas = tk.Canvas(master=canvas_frame, width=CANVAS_W, height=CANVAS_H, bg="black", highlightthickness=0)
canvas.pack()

screen = turtle.TurtleScreen(canvas)
screen.bgcolor("black")
screen.tracer(0)

player = turtle.RawTurtle(screen)
player.hideturtle()
player.penup()
player.speed(0)
player.shape("turtle")
player.color(THEME["ACCENT"])

hud = turtle.RawTurtle(screen)
hud.hideturtle()
hud.penup()

text_writer = turtle.RawTurtle(screen)
text_writer.hideturtle()
text_writer.penup()

scanline_writer = turtle.RawTurtle(screen)
scanline_writer.hideturtle()
scanline_writer.penup()
scanline_writer.speed(0)
scanline_writer.color("#111111")
scanline_writer.pensize(1)

# Game state
state = {
    "stage": "menu",
    "difficulty": "Medium",
    "glitches": [],
    "glitch_move_range": 0,
    "glitch_count": 0,
    "frame_delay": 0,
    "score": 0,
    "start_time": None,
    "paused_time": 0,
    "last_shield_time": -SHIELD_COOLDOWN,
    "shield_active_until": 0,
    "power_up": None,
    "power_up_until": 0,
    "data": load_data(),
    "player_alive": True,
    "shield_turtle": None,
    "max_player_health": 3,
    "player_health": 3,
    "player_invincible_until": 0,
    "score_multiplier": 1,
    "multiplier_until": 0,
    "slowmo_active": False,
    "slowmo_until": 0,
    "original_frame_delay": 100,
    "shield_drawn": False,
    "keys_pressed": {"up": False, "down": False, "left": False, "right": False}
}


# Utility functions
def write_centered(text, y, size=22, color="white"):
    text_writer.clear()
    text_writer.color(color)
    text_writer.goto(0, y)
    text_writer.write(text, align="center", font=(THEME["FONT_FACE"], size, "bold"))


def clear_screen_turtles():
    for g_data in state["glitches"]:
        try:
            g_data["turtle"].hideturtle()
            g_data["turtle"].clear()
        except Exception:
            pass
    state["glitches"].clear()

    if state["power_up"]:
        try:
            state["power_up"]["turtle"].hideturtle()
            state["power_up"]["turtle"].clear()
        except Exception:
            pass
        state["power_up"] = None
        state["power_up_until"] = 0

    if state["shield_turtle"]:
        try:
            state["shield_turtle"].hideturtle()
            state["shield_turtle"].clear()
        except Exception:
            pass
        state["shield_turtle"] = None
        state["shield_drawn"] = False


def draw_scanlines():
    scanline_writer.clear()
    scanline_writer.goto(-CANVAS_W // 2, CANVAS_H // 2)
    for y in range(CANVAS_H // 2, -CANVAS_H // 2, -2):
        scanline_writer.goto(-CANVAS_W // 2, y)
        scanline_writer.pendown()
        scanline_writer.goto(CANVAS_W // 2, y)
        scanline_writer.penup()
    screen.update()


# Game configurations
def set_difficulty(level):
    state["difficulty"] = level
    difficulty_label.config(text=f"Difficulty: {level}")
    apply_corruption()


def apply_corruption():
    level = state["difficulty"]
    cfg = DIFFICULTIES[level]
    corruption = state["data"].get("corruption_level", 0)
    state["glitch_count"] = cfg["count"] + corruption
    state["glitch_move_range"] = cfg["move"] + int(corruption * 1.5)
    state["frame_delay"] = max(30, cfg["delay"] - (corruption * 3))
    state["original_frame_delay"] = state["frame_delay"]
    corruption_label.config(text=f"Corruption: {corruption}")
    stats_label.config(text=f"Glitches: {state['glitch_count']}\nSpeed: {state['glitch_move_range']}\nDelay: {state['frame_delay']}ms")


def init_player():
    player.clear()
    player.showturtle()
    player.goto(0, 0)
    player.color(THEME["ACCENT"])


# Glitch system
def create_one_glitch(g_type, player_pos):
    g_data = {}
    g_turtle = turtle.RawTurtle(screen)
    g_turtle.hideturtle()
    g_turtle.penup()
    g_turtle.speed(0)

    while True:
        x = random.randint(-CANVAS_W // 2 + 20, CANVAS_W // 2 - 20)
        y = random.randint(-CANVAS_H // 2 + 20, CANVAS_H // 2 - 20)
        if math.hypot(x - player_pos[0], y - player_pos[1]) > 100:
            g_turtle.goto(x, y)
            break

    g_data["turtle"] = g_turtle
    g_data["type"] = g_type

    if g_type == "normal":
        g_turtle.shape("circle")
        g_turtle.shapesize(random.uniform(0.4, 1.2))
        g_turtle.color(random.choice(["red", "magenta", "yellow", "orange", "lime"]))
        g_data["health"] = 1
    elif g_type == "homer":
        g_turtle.shape("triangle")
        g_turtle.color("purple")
        g_data["health"] = 1
        g_data["speed_factor"] = random.uniform(0.05, 0.15)
        g_data["move_range"] = 4
    elif g_type == "dasher":
        g_turtle.shape("arrow")
        g_turtle.color("white")
        g_data["health"] = 1
        g_data["charge_range"] = 150
        g_data["charge_speed"] = 18
        g_data["charge_target"] = None
        g_data["dasher_state"] = "idle"
        g_data["cooldown_timer"] = 0
        g_data["move_range"] = 2
    elif g_type == "spawner":
        g_turtle.shape("square")
        g_turtle.shapesize(2.0, 2.0)
        g_turtle.color("#8B0000")
        g_data["health"] = 5
        g_data["last_spawn_time"] = time.time()
        g_data["spawn_rate"] = 5
        g_data["move_range"] = 3

    g_turtle.showturtle()
    return g_data


def spawn_glitches():
    current = len(state["glitches"])
    need = state["glitch_count"] - current
    player_pos = player.position()
    for _ in range(need):
        choice = random.random()
        g_type = "normal"
        if choice < 0.05 and state["stage"] == "playing":
            g_type = "spawner"
        elif choice < 0.15:
            g_type = "dasher"
        elif choice < 0.30:
            g_type = "homer"
        g_data = create_one_glitch(g_type, player_pos)
        state["glitches"].append(g_data)


# Glitch movement
def move_normal_glitch(g_data, move_range):
    g_turtle = g_data["turtle"]
    dx = random.randint(-move_range, move_range)
    dy = random.randint(-move_range, move_range)
    x = max(-CANVAS_W // 2 + 10, min(CANVAS_W // 2 - 10, g_turtle.xcor() + dx))
    y = max(-CANVAS_H // 2 + 10, min(CANVAS_H // 2 - 10, g_turtle.ycor() + dy))
    g_turtle.goto(x, y)
    if random.random() < 0.08:
        g_turtle.color(random.choice(["red", "magenta", "yellow", "orange", "lime", "white"]))


def move_homer_glitch(g_data, player_pos):
    g_turtle = g_data["turtle"]
    dx_rand = random.randint(-g_data["move_range"], g_data["move_range"])
    dy_rand = random.randint(-g_data["move_range"], g_data["move_range"])
    dx_chase = (player_pos[0] - g_turtle.xcor()) * g_data["speed_factor"]
    dy_chase = (player_pos[1] - g_turtle.ycor()) * g_data["speed_factor"]
    x = g_turtle.xcor() + dx_chase + dx_rand
    y = g_turtle.ycor() + dy_chase + dy_rand
    x = max(-CANVAS_W // 2 + 10, min(CANVAS_W // 2 - 10, x))
    y = max(-CANVAS_H // 2 + 10, min(CANVAS_H // 2 - 10, y))
    g_turtle.setheading(g_turtle.towards(player_pos))
    g_turtle.goto(x, y)


def move_dasher_glitch(g_data, player_pos):
    g_turtle = g_data["turtle"]
    now = time.time()

    if g_data["dasher_state"] == "idle":
        move_normal_glitch(g_data, g_data["move_range"])
        if g_turtle.distance(player_pos) < g_data["charge_range"]:
            g_data["dasher_state"] = "charging"
            g_data["charge_target"] = player_pos
            g_turtle.setheading(g_turtle.towards(g_data["charge_target"]))
            g_turtle.color("orange")
    elif g_data["dasher_state"] == "charging":
        g_turtle.forward(g_data["charge_speed"])
        if (g_turtle.distance(g_data["charge_target"]) < 20 or
                not (-CANVAS_W // 2 < g_turtle.xcor() < CANVAS_W // 2) or
                not (-CANVAS_H // 2 < g_turtle.ycor() < CANVAS_H // 2)):
            g_data["dasher_state"] = "cooldown"
            g_data["cooldown_timer"] = now + 2.0
            g_turtle.color("grey")
    elif g_data["dasher_state"] == "cooldown":
        if now > g_data["cooldown_timer"]:
            g_data["dasher_state"] = "idle"
            g_turtle.color("white")


def move_spawner_glitch(g_data, move_range):
    move_normal_glitch(g_data, g_data["move_range"])


def move_all_glitches():
    rng = state["glitch_move_range"]
    player_pos = player.position()
    newly_spawned = []

    for g_data in state["glitches"][:]:
        g_type = g_data["type"]
        if g_type == "normal":
            move_normal_glitch(g_data, rng)
        elif g_type == "homer":
            move_homer_glitch(g_data, player_pos)
        elif g_type == "dasher":
            move_dasher_glitch(g_data, player_pos)
        elif g_type == "spawner":
            move_spawner_glitch(g_data, rng)
            if time.time() - g_data["last_spawn_time"] > g_data["spawn_rate"]:
                g_data["last_spawn_time"] = time.time()
                new_g = create_one_glitch("normal", g_data["turtle"].position())
                newly_spawned.append(new_g)

    if newly_spawned:
        state["glitches"].extend(newly_spawned)


# Game cycle
def start_new_game():
    state["stage"] = "playing"
    state["score"] = 0
    state["start_time"] = time.time()
    state["paused_time"] = 0
    state["player_alive"] = True
    state["last_shield_time"] = time.time() * 1000 - SHIELD_COOLDOWN
    state["shield_active_until"] = 0
    state["power_up"] = None
    state["power_up_until"] = 0
    state["player_health"] = state["max_player_health"]
    state["player_invincible_until"] = 0
    state["score_multiplier"] = 1
    state["multiplier_until"] = 0
    state["slowmo_active"] = False
    state["slowmo_until"] = 0
    state["shield_drawn"] = False
    state["keys_pressed"] = {"up": False, "down": False, "left": False, "right": False}
    state["data"] = load_data()
    apply_corruption()

    text_writer.clear()
    hud.clear()
    clear_screen_turtles()
    spawn_glitches()
    init_player()
    update_hud()
    update_leaderboard_ui()
    screen.update()

    screen.ontimer(maybe_spawn_powerup, POWERUP_SPAWN_RATE)
    screen.ontimer(game_update, state["frame_delay"])


def end_game(died=True):
    state["stage"] = "over"
    state["player_alive"] = not died
    state["data"]["games_played"] += 1
    add_score_to_leaderboard(state["score"])

    if died:
        summary_file = generate_game_summary("died")
        corruption_msg = "Corruption +1"
        state["data"]["corruption_level"] = state["data"].get("corruption_level", 0) + 1
    else:
        summary_file = generate_game_summary("won")
        corruption_msg = "Corruption Reset!"
        state["data"]["corruption_level"] = 0

    save_data(state["data"])
    apply_corruption()
    update_leaderboard_ui()
    clear_screen_turtles()
    player.hideturtle()
    screen.bgcolor("black")
    text_writer.clear()

    if died:
        write_centered("💀 G L I T C H E D 💀", 80, size=28, color=THEME["WARN"])
    else:
        write_centered("✅ E S C A P E D ✅", 80, size=28, color="lime")

    text_writer.goto(0, 30)
    text_writer.write(f"Score: {state['score']}", align="center", font=(THEME["FONT_FACE"], 20, "bold"))
    text_writer.goto(0, -10)
    text_writer.color(THEME["WARN"] if died else "lime")
    text_writer.write(corruption_msg, align="center", font=(THEME["FONT_FACE"], 16, "bold"))

    if summary_file:
        text_writer.goto(0, -40)
        text_writer.color("cyan")
        text_writer.write(f"Summary saved: {summary_file}", align="center", font=(THEME["FONT_FACE"], 10, "normal"))

    text_writer.goto(0, -70)
    text_writer.color("white")
    text_writer.write("Press 'R' to Restart", align="center", font=(THEME["FONT_FACE"], 14, "bold"))
    screen.update()
    update_hud()


def quit_game():
    if state["stage"] == "playing":
        generate_game_summary("quit")
    save_data(state["data"])
    root.destroy()


# Player movement - FIXED: Proper diagonal movement
MOVE_STEP = 18


def key_press(key):
    state["keys_pressed"][key] = True


def key_release(key):
    state["keys_pressed"][key] = False


def process_movement():
    if state["stage"] != "playing":
        return

    dx = 0
    dy = 0

    if state["keys_pressed"]["up"]:
        dy += MOVE_STEP
    if state["keys_pressed"]["down"]:
        dy -= MOVE_STEP
    if state["keys_pressed"]["left"]:
        dx -= MOVE_STEP
    if state["keys_pressed"]["right"]:
        dx += MOVE_STEP

    # Normalize diagonal movement
    if dx != 0 and dy != 0:
        factor = 0.707  # 1/sqrt(2)
        dx *= factor
        dy *= factor

    if dx != 0 or dy != 0:
        new_x = max(-CANVAS_W // 2 + 20, min(CANVAS_W // 2 - 20, player.xcor() + dx))
        new_y = max(-CANVAS_H // 2 + 20, min(CANVAS_H // 2 - 20, player.ycor() + dy))

        # Set heading based on movement direction
        if dx != 0 or dy != 0:
            angle = math.degrees(math.atan2(dy, dx))
            player.setheading(angle)

        player.goto(new_x, new_y)


def move_up():
    key_press("up")


def move_down():
    key_press("down")


def move_left():
    key_press("left")


def move_right():
    key_press("right")


def stop_up():
    key_release("up")


def stop_down():
    key_release("down")


def stop_left():
    key_release("left")


def stop_right():
    key_release("right")


def toggle_pause():
    if state["stage"] == "over":
        return
    if state["stage"] == "playing":
        state["stage"] = "paused"
        state["paused_time"] = time.time()
        write_centered("⏸ P A U S E D ⏸", 20, size=28)
    elif state["stage"] == "paused":
        text_writer.clear()
        pause_duration = time.time() - state["paused_time"]
        state["start_time"] += pause_duration
        state["stage"] = "playing"
        screen.ontimer(game_update, state["frame_delay"])
    update_hud()


# Shield system - FIXED
def activate_shield(duration=SHIELD_DURATION):
    now = int(time.time() * 1000)
    if (now - state["last_shield_time"]) < SHIELD_COOLDOWN:
        return False

    state["last_shield_time"] = now
    state["shield_active_until"] = now + duration
    player.color("gold")

    if not state["shield_turtle"]:
        shield = turtle.RawTurtle(screen)
        shield.hideturtle()
        shield.penup()
        shield.pensize(2)
        shield.color("gold")
        state["shield_turtle"] = shield

    state["shield_drawn"] = False
    return True


def update_shield_visuals():
    now = int(time.time() * 1000)
    shield_active = now <= state["shield_active_until"]

    if shield_active and state["shield_turtle"]:
        st = state["shield_turtle"]
        x, y = player.position()

        # Redraw shield each frame to follow player
        st.clear()
        st.goto(x + 25, y)
        st.pendown()
        st.setheading(90)
        st.circle(25)
        st.penup()

    elif not shield_active:
        if state["shield_turtle"]:
            try:
                state["shield_turtle"].hideturtle()
                state["shield_turtle"].clear()
            except Exception:
                pass
            state["shield_turtle"] = None
            state["shield_drawn"] = False
        if now > state["player_invincible_until"]:
            player.color(THEME["ACCENT"])
        state["shield_active_until"] = 0


def key_shield():
    if state["stage"] == "playing":
        if activate_shield():
            state["score"] += 5 * state.get("score_multiplier", 1)
            update_hud()


# Powerup system
def maybe_spawn_powerup():
    if state["stage"] != "playing":
        return

    if state["power_up"] is None and random.random() < 0.65:
        p_type = random.choice(["repair_node", "time_warp", "system_purge", "multiplier"])
        p_turtle = turtle.RawTurtle(screen)
        p_turtle.hideturtle()
        p_turtle.penup()
        hexagon = ((0, 0), (10, 17.32), (30, 17.32), (40, 0), (30, -17.32), (10, -17.32))
        screen.register_shape("hexagon", hexagon)
        p_turtle.shape("hexagon")

        if p_type == "repair_node":
            p_turtle.shapesize(1.4)
            p_turtle.color(THEME["ACCENT"])
        elif p_type == "time_warp":
            p_turtle.color("blue")
            p_turtle.shapesize(1.2)
        elif p_type == "system_purge":
            p_turtle.color("red")
            p_turtle.shapesize(1.2)
        elif p_type == "multiplier":
            p_turtle.color("green")
            p_turtle.shapesize(1.2)

        p_turtle.goto(
            random.randint(-CANVAS_W // 2 + 30, CANVAS_W // 2 - 30),
            random.randint(-CANVAS_H // 2 + 30, CANVAS_H // 2 - 30)
        )
        p_turtle.showturtle()

        state["power_up"] = {"turtle": p_turtle, "type": p_type}
        state["power_up_until"] = time.time() + (POWERUP_DURATION / 1000.0)
        screen.ontimer(remove_powerup, POWERUP_DURATION)

    screen.ontimer(maybe_spawn_powerup, POWERUP_SPAWN_RATE)


def remove_powerup():
    if state["power_up"]:
        try:
            state["power_up"]["turtle"].hideturtle()
            state["power_up"]["turtle"].clear()
        except Exception:
            pass
        state["power_up"] = None
        state["power_up_until"] = 0


def purge_all_glitches():
    glitches_to_remove = []
    for g_data in state["glitches"]:
        if g_data["type"] != "spawner":
            try:
                g_data["turtle"].hideturtle()
                g_data["turtle"].clear()
            except Exception:
                pass
            glitches_to_remove.append(g_data)
            state["score"] += 10 * state.get("score_multiplier", 1)
    state["glitches"] = [g for g in state["glitches"] if g not in glitches_to_remove]


def handle_mouse_click(x, y):
    if state["stage"] != "playing":
        return

    if state["power_up"] and state["power_up"]["turtle"].distance(x, y) < 30:
        p_type = state["power_up"]["type"]
        if p_type == "repair_node":
            activate_shield(1500)
            state["score"] += 50 * state.get("score_multiplier", 1)
        elif p_type == "time_warp":
            if not state.get("slowmo_active", False):
                state["original_frame_delay"] = state["frame_delay"]
                state["frame_delay"] = int(state["frame_delay"] * 1.8)
                state["slowmo_until"] = time.time() + 5.0
                state["slowmo_active"] = True
        elif p_type == "system_purge":
            purge_all_glitches()
        elif p_type == "multiplier":
            state["score_multiplier"] = 2
            state["multiplier_until"] = time.time() + 10.0

        remove_powerup()
        update_hud()


# Collision detection
def check_collisions():
    now = time.time()
    shield_active = now <= state["shield_active_until"]
    invincible = now <= state["player_invincible_until"]

    player_pos = player.position()
    glitches_to_remove = []

    for g_data in state["glitches"]:
        g_turtle = g_data["turtle"]

        # Quick distance check using squared distance
        dx = player_pos[0] - g_turtle.xcor()
        dy = player_pos[1] - g_turtle.ycor()
        dist_squared = dx * dx + dy * dy
        collision_threshold = 12 + g_turtle.shapesize()[0] * 5

        if dist_squared < collision_threshold * collision_threshold:
            if shield_active:
                g_data["health"] -= 1
                if g_data["type"] == "spawner" and g_data["health"] > 0:
                    g_turtle.shapesize(g_turtle.shapesize()[0] * 0.95)
                if g_data["health"] <= 0:
                    g_turtle.hideturtle()
                    g_turtle.clear()
                    glitches_to_remove.append(g_data)
                    state["score"] += 10 * state.get("score_multiplier", 1)
            elif not invincible:
                state["player_health"] -= 1
                state["player_invincible_until"] = now + 1.0
                player.color("red")
                if state["player_health"] <= 0:
                    return True

    if glitches_to_remove:
        state["glitches"] = [g for g in state["glitches"] if g not in glitches_to_remove]

    return False


# Main game loop
def check_powerup_timers():
    now = time.time()

    if state["score_multiplier"] > 1 and now > state["multiplier_until"]:
        state["score_multiplier"] = 1

    if state["slowmo_active"] and now > state["slowmo_until"]:
        state["slowmo_active"] = False
        state["frame_delay"] = state["original_frame_delay"]
        screen.ontimer(game_update, state["frame_delay"])
        return True

    if now > state["player_invincible_until"]:
        if int(now * 1000) > state["shield_active_until"]:
            player.color(THEME["ACCENT"])
    elif not (int(now * 1000) <= state["shield_active_until"]):
        player.color("red" if int(now * 10) % 2 == 0 else THEME["ACCENT"])

    return False


def game_update():
    if state["stage"] != "playing":
        return

    rescheduled = check_powerup_timers()

    time_elapsed = time.time() - state["start_time"]
    if time_elapsed > WIN_TIME_SECONDS:
        end_game(died=False)
        return

    spawn_glitches()
    process_movement()
    move_all_glitches()
    update_shield_visuals()

    if check_collisions():
        end_game(died=True)
        return

    if state["power_up"]:
        if time.time() > state["power_up_until"]:
            remove_powerup()

    state["score"] += 1 * state.get("score_multiplier", 1)
    update_hud()
    screen.update()

    if not rescheduled:
        screen.ontimer(game_update, state["frame_delay"])


# HUD system
def update_hud():
    hud.clear()
    hud.color("white")
    hud.goto(-CANVAS_W // 2 + 15, CANVAS_H // 2 - 35)
    health_str = f"Integrity: {'❤️ ' * state['player_health']}{'🖤 ' * (state['max_player_health'] - state['player_health'])}"
    hud.write(health_str, font=(THEME["FONT_FACE"], 12, "normal"))

    hud.goto(-CANVAS_W // 2 + 15, CANVAS_H // 2 - 60)
    score_str = f"Score: {state['score']}"
    if state["score_multiplier"] > 1:
        hud.color("lime")
        score_str += " (x2)"
    hud.write(score_str, font=(THEME["FONT_FACE"], 14, "normal"))
    hud.color("white")

    hud.goto(CANVAS_W // 2 - 180, CANVAS_H // 2 - 35)
    hud.write(f"High: {get_top_score()}", font=(THEME["FONT_FACE"], 12, "normal"))

    if state["stage"] == "playing":
        time_elapsed = time.time() - state["start_time"]
        time_remaining = max(0, WIN_TIME_SECONDS - time_elapsed)
        hud.goto(0, CANVAS_H // 2 - 35)
        hud.color("lime")
        hud.write(f"Time: {int(time_remaining)}s", align="center", font=(THEME["FONT_FACE"], 14, "bold"))

    if state["stage"] == "menu":
        hud.goto(0, 0)
        hud.write("Press Start", align="center", font=(THEME["FONT_FACE"], 16, "bold"))

    screen.update()


# UI components
def create_styled_button(parent, text, command, color_base, color_active):
    return tk.Button(
        parent, text=text, command=command, font=font_m,
        bg=color_base, fg=THEME["FG"],
        activebackground=color_active, activeforeground=THEME["FG"],
        relief=tk.FLAT, width=18, pady=5
    )


def create_styled_label(parent, text, font, fg=THEME["FG"], justify="center"):
    return tk.Label(parent, text=text, font=font, bg=THEME["BG"], fg=fg, justify=justify)


start_button = create_styled_button(control_frame, "Start Game", start_new_game, THEME["ACCENT_BTN"], "#008a8a")
start_button.pack(pady=4)

pause_btn = create_styled_button(control_frame, "Pause / Resume", toggle_pause, "#555555", "#444444")
pause_btn.pack(pady=4)

quit_btn = create_styled_button(control_frame, "Quit Game", quit_game, THEME["WARN_BTN"], THEME["WARN"])
quit_btn.pack(pady=(10, 4))

tk.Frame(control_frame, height=2, bg="#333").pack(fill=tk.X, pady=10)

difficulty_label = create_styled_label(control_frame, f"Difficulty: {state['difficulty']}", font_m)
difficulty_label.pack(pady=(5, 2))

diff_frame = tk.Frame(control_frame, bg=THEME["BG"])
diff_frame.pack()

tk.Button(diff_frame, text="Easy", command=lambda: set_difficulty("Easy"),
          font=font_s, bg="#2a2", fg="white", relief=tk.FLAT, width=6).pack(side=tk.LEFT, padx=3)
tk.Button(diff_frame, text="Medium", command=lambda: set_difficulty("Medium"),
          font=font_s, bg="#aa2", fg="white", relief=tk.FLAT, width=6).pack(side=tk.LEFT, padx=3)
tk.Button(diff_frame, text="Hard", command=lambda: set_difficulty("Hard"),
          font=font_s, bg="#a22", fg="white", relief=tk.FLAT, width=6).pack(side=tk.LEFT, padx=3)

tk.Frame(control_frame, height=2, bg="#333").pack(fill=tk.X, pady=10)

corruption_label = create_styled_label(control_frame, "Corruption: 0", font_m, fg=THEME["WARN"])
corruption_label.pack(pady=2)

stats_label = create_styled_label(control_frame, "Glitches: 0\nSpeed: 0\nDelay: 0ms", font_s, justify="left")
stats_label.pack(pady=2)

tk.Frame(control_frame, height=2, bg="#333").pack(fill=tk.X, pady=10)

leaderboard_title = create_styled_label(control_frame, "--- High Scores ---", font_m, fg=THEME["ACCENT"])
leaderboard_title.pack(pady=(5, 2))

leaderboard_label = create_styled_label(control_frame, "1. 0\n2. 0\n3. 0\n4. 0\n5. 0", font_s, justify="left")
leaderboard_label.pack(pady=2)


def update_leaderboard_ui():
    scores = state["data"].get("high_scores", [])
    scores_text = ""
    for i in range(MAX_LEADERBOARD_ENTRIES):
        score = scores[i] if i < len(scores) else 0
        scores_text += f"{i+1}. {score}\n"
    leaderboard_label.config(text=scores_text.strip())


tk.Frame(control_frame, height=2, bg="#333").pack(fill=tk.X, pady=10)

info_label = create_styled_label(
    control_frame,
    "Controls:\n[Arrows] — Move\n[Space] — Shield\n[Click] — PowerUp\n[P/R] — Pause/Restart",
    font_s,
    justify="left"
)
info_label.pack(pady=5)

# Input - FIXED: Using onkeypress and onkeyrelease
screen.listen()
screen.onkeypress(move_up, "Up")
screen.onkeypress(move_down, "Down")
screen.onkeypress(move_left, "Left")
screen.onkeypress(move_right, "Right")
screen.onkeyrelease(stop_up, "Up")
screen.onkeyrelease(stop_down, "Down")
screen.onkeyrelease(stop_left, "Left")
screen.onkeyrelease(stop_right, "Right")
screen.onkey(key_shield, "space")
screen.onkey(toggle_pause, "p")
screen.onkey(toggle_pause, "P")
screen.onkey(start_new_game, "r")
screen.onkey(start_new_game, "R")
screen.onclick(handle_mouse_click)


# Menu
def show_main_menu():
    state["stage"] = "menu"
    screen.bgcolor("black")
    text_writer.clear()
    hud.clear()
    clear_screen_turtles()

    write_centered("⚡ GLITCH ESCAPE ⚡", 80, size=36)
    text_writer.goto(0, 16)
    text_writer.color(THEME["FG"])
    text_writer.write("Survive 90 seconds to reset the Corruption.",
                      align="center", font=(THEME["FONT_FACE"], 14, "normal"))
    text_writer.goto(0, -50)
    text_writer.color(THEME["ACCENT"])
    text_writer.write("Press Start to Play",
                      align="center", font=(THEME["FONT_FACE"], 16, "bold"))

    state["data"] = load_data()
    apply_corruption()
    update_leaderboard_ui()
    draw_scanlines()
    spawn_glitches()
    screen.update()


# Cleanup and start
def on_closing():
    if state["stage"] == "playing":
        generate_game_summary("quit")
    save_data(state["data"])
    root.destroy()


root.protocol("WM_DELETE_WINDOW", on_closing)
show_main_menu()
root.mainloop()
