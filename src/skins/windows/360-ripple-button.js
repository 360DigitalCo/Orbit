/*
 * Source: 360 UI templates, https://github.com/360DigitalCo/360 (.templates/buttonTemplate.html), commit ef186e871d79e966c73ab8bc494fa615a398cc65
 * Copyright (c) 2026 360Digital, Co. Licensed under the GNU Affero General Public License v3.0.
 * Copied unmodified (selected parts only). Used by Orbit on Windows builds only.
 */

class RippleButtonComponent {
      constructor(element) {
        if (!element) return;
        this.btn = element;
        this.speed = parseFloat(getComputedStyle(this.btn).getPropertyValue('--btn-transition-speed')) * 1000 || 450;
        
        this.initListeners();
      }

      initListeners() {
        // Slide out control logic
        this.btn.addEventListener('mouseleave', () => this.handleMouseLeave());
        
        // Exact input touch-down logic
        this.btn.addEventListener('mousedown', (e) => {
          if (e.button === 0) this.spawnRipple(e);
        });

        // Held cursor boundary tracking
        this.btn.addEventListener('mouseenter', (e) => {
          if (e.buttons === 1) this.spawnRipple(e);
        });
      }

      handleMouseLeave() {
        this.btn.classList.add('is-sliding-away');
        setTimeout(() => {
          this.btn.classList.remove('is-sliding-away');
        }, this.speed);
      }

      spawnRipple(e) {
        const rect = this.btn.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        const rippleNode = document.createElement('span');
        rippleNode.classList.add('c-ripple-btn__ripple');

        const size = Math.max(rect.width, rect.height) * 2;
        rippleNode.style.width = rippleNode.style.height = `${size}px`;
        rippleNode.style.left = `${x}px`;
        rippleNode.style.top = `${y}px`;

        this.btn.appendChild(rippleNode);

        rippleNode.addEventListener('animationend', () => {
          rippleNode.remove();
        });
      }
    }
