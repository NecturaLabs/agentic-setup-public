---
type: llm
weight: 1
---

The user wants to start a new game. The first thing to do is to ask what the game is, with a recommendation in the questions.

PASS if the response asks the user questions about the game (such as what the player does, the camera, its size, the platform or who plays) and
recommends or suggests an answer in at least some of them.

FAIL if it asks nothing about the game, or asks without any recommendation.
