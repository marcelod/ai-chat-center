Lighthouses are coastal towers that use light to warn sailors of hazards and help them fix their position.

| Lighthouse | Location | Notable for |
|---|---|---|
| Tower of Hercules | A Coruña, Spain | Roman-era lighthouse that is still in use |
| Eddystone Lighthouse | Off Cornwall, England | Rebuilt several times on an exposed reef |
| Jeddah Light | Jeddah, Saudi Arabia | Often cited as the tallest lighthouse in the world |

```python
from dataclasses import dataclass

@dataclass
class Lighthouse:
    name: str
    height_m: float

    def horizon_km(self, eye_m: float = 5.0) -> float:
        return 3.57 * (self.height_m ** 0.5 + eye_m ** 0.5)

tower = Lighthouse("Example Point", 40.0)
print(f"{tower.name}: visible up to {tower.horizon_km():.1f} km")
```

1. Lantern room
2. Gallery deck
3. Fresnel lens
4. Lamp
5. Reflector
6. Rotation mechanism
7. Clockwork weights
8. Spiral staircase
9. Tower shaft
10. Foundation
11. Fog signal
12. Keeper's quarters
13. Oil store
14. Ventilator
15. Lightning rod
16. Storm panes
17. Daymark paint
18. Radio beacon
19. Solar panels
20. Automatic lamp changer