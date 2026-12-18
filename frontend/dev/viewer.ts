import { mount } from 'svelte'
import '../src/style.css'
import ViewerHarness from './ViewerHarness.svelte'

mount(ViewerHarness, { target: document.getElementById('app')! })
