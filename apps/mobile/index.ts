// First: PowerSync's async iterators need it.
import "@azure/core-asynciterator-polyfill";
import "expo-router/entry";
// With the app closed Android runs only this file: the buttons on notifications have to be known from here.
import "./src/notifications/done";
